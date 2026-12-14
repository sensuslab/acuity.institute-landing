"""Offline text extraction from verified, public asset bytes."""
import io
import json
import posixpath
import re
import subprocess
import sys
import tempfile
import zipfile
from html.parser import HTMLParser
from urllib.parse import unquote

from defusedxml.ElementTree import fromstring

CHUNK_SIZE = 4500
MAX_TEXT = 10_000_000
ARCHIVE_MAX = 128 * 1024 * 1024
ENTRY_MAX = 12 * 1024 * 1024
HEADINGS = re.compile(r"^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$", re.MULTILINE)
FRONTMATTER = re.compile(r"\A---[ \t]*\r?\n.*?^---[ \t]*\r?\n", re.MULTILINE | re.DOTALL)
BLOCK_TAGS = set("p br div h1 h2 h3 h4 h5 h6 li section article td th blockquote pre hr".split())
HIDDEN_TAGS = {"style", "script", "head", "template", "svg"}


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = []

    def handle_starttag(self, tag, attrs):
        if tag in HIDDEN_TAGS:
            self.hidden.append(tag)
        elif tag in BLOCK_TAGS and not self.hidden:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if self.hidden and self.hidden[-1] == tag:
            self.hidden.pop()
        elif tag in BLOCK_TAGS and not self.hidden:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def markup_text(data: bytes) -> str:
    parser = VisibleText()
    parser.feed(data.decode("utf-8-sig", errors="replace"))
    return re.sub(r"\n\s*\n+", "\n\n", "".join(parser.parts)).strip()


def archive(data: bytes) -> zipfile.ZipFile:
    book = zipfile.ZipFile(io.BytesIO(data) if isinstance(data, bytes) else data)
    entries = book.infolist()
    names = {entry.filename for entry in entries}
    if (len(entries) != len(names) or len(entries) > 10000
            or sum(entry.file_size for entry in entries) > 2 * 1024**3):
        book.close()
        raise ValueError("Archive exceeds extraction budget")
    return book


def read_entry(zf, name: str) -> bytes:
    # Embedded image bytes stay compressed. Bound actual reads including repeated spine items.
    size = zf.getinfo(name).file_size
    zf.text_bytes = getattr(zf, "text_bytes", 0) + size
    if size > ENTRY_MAX or zf.text_bytes > ARCHIVE_MAX:
        raise ValueError("Archive entry exceeds extraction budget")
    return zf.read(name)


def zip_reference(directory: str, target: str) -> str:
    return posixpath.normpath(posixpath.join(directory, unquote(target.split("#", 1)[0])))


def markdown_sections(data: bytes):
    content = FRONTMATTER.sub("", data.decode("utf-8-sig").replace("\r\n", "\n"), count=1)
    position, heading = 0, None
    for match in HEADINGS.finditer(content):
        yield heading, {}, content[position:match.start()]
        position, heading = match.end(), match.group(2)[:300]
    yield heading, {}, content[position:]


def epub_sections(data: bytes):
    with archive(data) as zf:
        container = fromstring(read_entry(zf, "META-INF/container.xml"))
        root = container.find(".//{*}rootfile")
        if root is None:
            raise ValueError("EPUB has no package document")
        opf = root.attrib["full-path"]
        package = fromstring(read_entry(zf, opf))
        manifest = {item.attrib.get("id"): item.attrib.get("href", "")
                    for item in package.findall("./{*}manifest/{*}item")
                    if item.attrib.get("media-type") in ("application/xhtml+xml", "text/html")}
        directory = posixpath.dirname(opf)
        for index, element in enumerate(package.findall("./{*}spine/{*}itemref"), 1):
            href = manifest.get(element.attrib.get("idref"))
            if not href:
                continue
            name = zip_reference(directory, href)
            html = read_entry(zf, name)
            title = re.search(br"<h[1-6]\b[^>]*>(.*?)</h[1-6]\s*>", html, flags=re.I | re.S)
            heading = markup_text(title.group(1))[:300] if title else None
            yield heading, {"section": index}, markup_text(html)


def pdf_sections(data: bytes):
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data) if isinstance(data, bytes) else data)
    if reader.is_encrypted or len(reader.pages) > 5000:
        raise ValueError("PDF exceeds extraction budget")
    for index, page in enumerate(reader.pages, 1):
        yield None, {"page": index}, page.extract_text() or ""


def embedded_pdf_text(stream):
    """Read only existing text. Poppler separates physical pages with form feeds."""
    with tempfile.TemporaryFile() as output:
        subprocess.run(["pdftotext", "-enc", "UTF-8", "-", "-"], stdin=stream, stdout=output,
                       stderr=subprocess.DEVNULL, timeout=35, check=True)
        if output.tell() > 4 * MAX_TEXT:
            raise ValueError("PDF text exceeds extraction budget")
        output.seek(0)
        pages = output.read().decode("utf-8").removesuffix("\f").split("\f")
        if len(pages) > 5000:
            raise ValueError("PDF exceeds extraction budget")
        for index, text in enumerate(pages, 1):
            yield None, {"page": index}, text


def pptx_sections(data: bytes):
    relns = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
    drawing = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
    with archive(data) as zf:
        deck = fromstring(read_entry(zf, "ppt/presentation.xml"))
        rels = fromstring(read_entry(zf, "ppt/_rels/presentation.xml.rels"))
        targets = {rel.get("Id"): rel.get("Target", "") for rel in rels
                   if rel.get("TargetMode") != "External" and rel.get("Type", "").endswith("/slide")}
        for index, slide in enumerate(deck.findall("./{*}sldIdLst/{*}sldId"), 1):
            target = targets.get(slide.get(relns + "id"))
            if not target:
                continue
            filename = target.lstrip("/") if target.startswith("/") else zip_reference("ppt", target)
            xml = fromstring(read_entry(zf, filename))
            paragraphs = ["".join(node.text or "" for node in p.iter(drawing + "t"))
                          for p in xml.iter(drawing + "p")]
            yield next((p[:300] for p in paragraphs if p.strip()), None), {"slide": index}, "\n".join(paragraphs)


def chunks(text: str):
    text = text.strip()
    while len(text) > CHUNK_SIZE:
        end = max(text.rfind("\n\n", CHUNK_SIZE // 2, CHUNK_SIZE), text.rfind(" ", CHUNK_SIZE // 2, CHUNK_SIZE))
        if end < 0:
            end = CHUNK_SIZE
        yield text[:end].strip()
        text = text[end:].lstrip()
    if text:
        yield text


def extract(fmt: str, source: bytes) -> list[list]:
    if fmt == "text":
        sections = [(None, {}, source.decode("utf-8-sig"))]
    else:
        parser = {"markdown": markdown_sections, "epub": epub_sections,
                  "pdf": pdf_sections, "pdf-text": embedded_pdf_text, "pptx": pptx_sections}[fmt]
        sections = parser(source)
    result, total = [], 0
    for section, (heading, locator, text) in enumerate(sections, 1):
        total += len(text)
        if total > MAX_TEXT or len(result) > 10000:
            raise ValueError("Text exceeds extraction budget")
        for part, chunk in enumerate(chunks(text), 1):
            result.append([heading, {"section": section, **locator, "part": part}, chunk])
    return result


def main():
    if sys.platform == "linux":
        import resource

        resource.setrlimit(resource.RLIMIT_CPU, (40, 45))
        resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_FSIZE, (4 * MAX_TEXT, 4 * MAX_TEXT))
    stream = sys.stdin.buffer
    data = stream if stream.seekable() and sys.argv[1] in {"epub", "pdf", "pdf-text", "pptx"} else stream.read()
    sys.stdout.write(json.dumps(extract(sys.argv[1], data), ensure_ascii=False))


if __name__ == "__main__":
    main()
