(function () {
  try {
    var saved = localStorage.getItem('bibliotk-theme');
    if (saved === 'dark' || saved === 'light') {
      document.documentElement.setAttribute('data-theme', saved);
    }
  } catch (_) {}
})();
