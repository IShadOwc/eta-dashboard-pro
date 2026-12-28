import nodemailer from 'nodemailer';
import logger from './logger.js';
import dotenv from 'dotenv';
dotenv.config();

// Konfiguracja pobrana z poprzedniej wersji systemu (mail.php)
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.iq.pl',
  port: process.env.SMTP_PORT || 465,
  secure: true, // true for 465, false for other ports
  auth: {
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
  tls: {
    rejectUnauthorized: false
  }
});

/**
 * Sends an email
 * @param {string} to - Recipient email address
 * @param {string} subject - Email subject
 * @param {string} html - HTML body of the email
 */
export const sendEmail = async (to, subject, html) => {
  try {
    // Zgodnie z prośbą - całkowita blokada wysyłania maili do konta admin
    if (to === 'admin@etagliwice.pl' || to === 'admin') {
      logger.info('[BLOCKED] Zablokowano wysyłkę maila do systemowego konta admin.');
      return true; // Zwracamy true, aby aplikacja nie wyrzucała błędu użytkownikowi
    }

    const info = await transporter.sendMail({
      from: '"Dashboard ETA" <dashboard@etagliwice.pl>',
      to,
      subject,
      html,
    });
    logger.info(`Email sent to ${to}: ${info.messageId}`);
    
    return true;
  } catch (error) {
    logger.error(`Error processing email to ${to}: ${error.message}`);
    return false;
  }
};
