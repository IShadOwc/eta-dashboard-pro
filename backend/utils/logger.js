import chalk from 'chalk';

const logger = {
  info: (msg) => console.log(chalk.blue.bold('[INFO] ') + chalk.blue(msg)),
  success: (msg) => console.log(chalk.green.bold('[SUCCESS] ') + chalk.green(msg)),
  warn: (msg) => console.log(chalk.yellow.bold('[WARN] ') + chalk.yellow(msg)),
  error: (msg) => console.log(chalk.red.bold('[ERROR] ') + chalk.red(msg)),
  debug: (msg) => console.log(chalk.magenta.bold('[DEBUG] ') + chalk.magenta(msg))
};

export default logger;
