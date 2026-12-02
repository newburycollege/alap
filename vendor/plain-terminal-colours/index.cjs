// PostCSS can format diagnostics without ANSI escapes.
const plain = value => String(value)
const colours = {
  bold: plain,
  cyan: plain,
  gray: plain,
  green: plain,
  magenta: plain,
  red: plain,
  yellow: plain,
}

module.exports = {
  ...colours,
  isColorSupported: false,
  createColors: () => colours,
}
