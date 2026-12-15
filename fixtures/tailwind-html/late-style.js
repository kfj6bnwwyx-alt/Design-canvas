const style = document.createElement('style');
style.textContent = ':root { --late-brand: #123456; } .late-note { color: var(--late-brand); }';
document.head.append(style);
