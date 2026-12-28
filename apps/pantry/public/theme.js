// Runs before the styles, so a saved palette never flashes the other one. Key: core/theme.ts, tested.
try {
  const theme = localStorage.getItem('pantry.theme.v1');
  if (theme === 'day' || theme === 'night') document.documentElement.setAttribute('data-theme', theme);
} catch {
  // Storage is off: the page follows the device.
}
