// The policy needs only the appearance setting, even when a session exists.
try {
  if (localStorage.getItem('fd:theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark';
  }
} catch {
  // The default site theme also works with browser storage disabled.
}
