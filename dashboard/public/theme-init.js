(() => {
  try {
    const saved = localStorage.getItem('finsys-theme');
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = saved || (prefersDark ? 'dark' : 'light');
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();
