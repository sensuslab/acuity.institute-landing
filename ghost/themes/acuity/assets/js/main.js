/* Acuity Updates: copy-link sharing and closing the mobile menu. No dependencies. */
(function () {
  document.querySelectorAll('[data-copy-link]').forEach(function (button) {
    button.addEventListener('click', function () {
      var url = button.getAttribute('data-copy-link');
      var label = button.querySelector('[data-copy-label]');
      var status = document.querySelector('[data-copy-status]');
      var done = function () {
        if (label) { label.textContent = 'Link copied'; setTimeout(function () { label.textContent = 'Copy link'; }, 2400); }
        if (status) status.textContent = 'Link copied to clipboard';
      };
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        navigator.share({ title: document.title, url: url }).catch(function () {});
        return;
      }
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy this link', url); });
      else window.prompt('Copy this link', url);
    });
  });
  var menu = document.querySelector('.ac-nav-mobile');
  if (menu) {
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
    document.addEventListener('click', function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  }
})();
