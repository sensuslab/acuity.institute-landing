import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyLibraryRightsDefaults} from '../scripts/library-manifest.mjs';
import {publicLibraryCatalogue} from '../scripts/library-public-catalogue.mjs';
function fixture(){
 const make=(n,format,visibility='public')=>({sha256:n.repeat(64),format,bytes:100,key:`library/assets/${n.repeat(64)}.${format}`,visibility,role:'source',recordIds:['source'],sourceUrl:'https://www.dropbox.com/file?rlkey=PRIVATE',provenance:{secret:'PRIVATE'}});
 const assets=[make('a','pdf'),make('b','epub'),make('c','pdf','private')];
 const source={id:'source',title:'Source',description:'Text https://www.dropbox.com/shared?rlkey=PRIVATE',sourceUrl:'https://www.dropbox.com/shared?rlkey=PRIVATE',originalFilename:'PRIVATE',kind:'book',assets:assets.slice(0,2),overviews:[{id:'overview-source',sourceBookIds:['source'],title:'Overview',assets:[assets[2]]}]};
 return {version:1,release:'test',createdAt:'2026-10-27',assets,books:[source,{id:'private',title:'PRIVATE TITLE',assets:[assets[2]]}]};
}
test('Public catalogue retains paired formats and excludes private files and access-bearing provenance',()=>{
 const out=publicLibraryCatalogue(fixture());assert.equal(out.books.length,1);assert.equal(out.assets.length,2);assert.equal(out.books[0].capabilities.ebook,true);assert.equal(out.books[0].overviews.length,0);assert.equal(out.books[0].sourceUrl,'');
 assert.doesNotMatch(JSON.stringify(out),/PRIVATE|dropbox\.com|rlkey|"provenance":|originalFilename/);assert.match(out.books[0].pdf,/^https:\/\/assets.acuity.institute\//);
});
test('Same-title distinct content is preserved; identical identities are rejected',()=>{
 const full=fixture();full.books[1].title=full.books[0].title;full.assets[2].visibility='public';const out=publicLibraryCatalogue(full);assert.equal(out.books.length,2);assert.equal(out.books[0].overviews.length,1);
 assert.throws(()=>publicLibraryCatalogue({...full,assets:[...full.assets,full.assets[0]]}),/duplicate asset/);
});
test('A missing private EPUB cannot leave an ebook launcher enabled',()=>{
 const full=fixture();full.assets[1].visibility='private';const out=publicLibraryCatalogue(full);assert.equal(out.books[0].capabilities.ebook,false);assert.equal(out.books[0].epub,undefined);
 full.assets[0].key='library/assets/wrong.pdf';assert.throws(()=>publicLibraryCatalogue(full),/Invalid/);
});

test('The public release carries standard rights notices and preserves edition-specific terms', () => {
  const full = fixture();
  const [source, contributor] = full.books;
  source.rights = "From the curator's private collection. Publication rights for this edition are to be confirmed before public release.";
  contributor.author = 'Acuity Institute';
  contributor.rights = 'Third-party source material retains its respective rights.';
  full.assets[2].visibility = 'public';
  const editionRights = { status: 'public_domain', jurisdiction: 'US', full_text: 'allowed' };
  full.books.push({ ...source, id: 'licensed-edition', rightsMetadata: editionRights });

  applyLibraryRightsDefaults(full.books);
  const [publicSource, publicContributor, publicEdition] = publicLibraryCatalogue(full).books;
  assert.equal(publicSource.rightsMetadata.status, 'source_terms_apply');
  assert.match(publicSource.rights, /Internet Archive.*personal use and download.*Sharing and redistribution/);
  assert.match(publicSource.rightsMetadata.notes, /claims no ownership, copyright or licensing authority/);
  assert.equal(publicSource.rightsMetadata.full_text, undefined);
  assert.equal(publicSource.rightsMetadata.training_use, undefined);
  assert.equal(publicContributor.rightsMetadata.status, 'contributor_terms_apply');
  assert.match(publicContributor.rightsMetadata.notes, /contributor-supplied.*Third-party source material/);
  assert.deepEqual(publicEdition.rightsMetadata, editionRights);
});

test('MCP use follows approved public asset identities and preserves source restrictions', async () => {
  const {applyLibraryMcpAccess} = await import('../scripts/library-manifest.mjs');
  const full = fixture();
  const [book] = full.books;
  const overview = book.overviews[0];
  for (const a of full.assets) Object.assign(a, {status:'verified', mcpUse:'personal_use'});
  applyLibraryRightsDefaults(full.books);
  applyLibraryMcpAccess(full.books,full.assets);
  assert.equal(book.rightsMetadata.mcp_use,'personal_use');
  assert.equal(book.rightsMetadata.full_text,undefined);
  assert.equal(book.rightsMetadata.training_use,undefined);
  assert.equal(overview.rightsMetadata,undefined);
  Object.assign(full.assets[2],{visibility:'public',recordIds:[overview.id]});
  applyLibraryMcpAccess(full.books,full.assets);
  assert.equal(publicLibraryCatalogue(full).books[0].overviews[0].rightsMetadata.mcp_use,'personal_use');
  book.rightsMetadata = {full_text:'denied'};
  applyLibraryMcpAccess(full.books,full.assets);
  assert.deepEqual(book.rightsMetadata,{full_text:'denied'});
  book.rightsMetadata = {};
  full.assets[1].recordIds = ['different-edition'];
  applyLibraryMcpAccess(full.books,full.assets);
  assert.deepEqual(book.rightsMetadata,{});
});
