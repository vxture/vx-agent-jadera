const buttons = [...document.querySelectorAll('[data-scenario]')];
for (const button of buttons) button.addEventListener('click', () => {
  const id = button.getAttribute('data-scenario');
  for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
  for (const panel of document.querySelectorAll('.scenario-panel')) panel.hidden = panel.id !== `scenario-${id}`;
});
