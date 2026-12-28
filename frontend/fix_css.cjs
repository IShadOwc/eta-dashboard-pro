const fs = require('fs');
const content = fs.readFileSync('src/index.css', 'utf8');
const goodContent = content.split('\n').slice(0, 50).join('\n');
const newCss = `
.react-resizable-handle {
  position: absolute;
  width: 24px;
  height: 24px;
  bottom: 0;
  right: 0;
  cursor: se-resize;
  z-index: 50;
  background-image: none !important;
}

.react-resizable-handle::after {
  content: '';
  position: absolute;
  right: 6px;
  bottom: 6px;
  width: 10px;
  height: 10px;
  border-right: 3px solid #3b82f6;
  border-bottom: 3px solid #3b82f6;
  border-radius: 1px;
}

.dark .react-resizable-handle::after {
  border-right: 3px solid #60a5fa;
  border-bottom: 3px solid #60a5fa;
}
`;
fs.writeFileSync('src/index.css', goodContent + newCss, 'utf8');
