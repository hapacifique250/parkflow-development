import { config } from "@/config/env.js";
import nodemailer from "nodemailer";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface MailTransport {
  send(message: MailMessage): Promise<void>;
}

let transport: MailTransport | null = null;

const smtpTransport = config.mail
  ? nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.secure,
      ...(config.mail.username && config.mail.password
        ? { auth: { user: config.mail.username, pass: config.mail.password } }
        : {}),
    })
  : null;

/** Allows a custom transport to be supplied by tests or another mail provider. */
export const configureMailTransport = (t: MailTransport): void => {
  transport = t;
};

/** Messages "sent" outside production — lets tests read reset links. */
export const devOutbox: MailMessage[] = [];

export const sendMail = async (message: MailMessage): Promise<void> => {
  if (transport) {
    await transport.send(message);
    return;
  }

  if (smtpTransport && config.mail) {
    await smtpTransport.sendMail({
      from: {
        address: config.mail.fromEmail,
        ...(config.mail.fromName ? { name: config.mail.fromName } : {}),
      },
      ...message,
    });
    return;
  }

  if (config.environment === "production") {
    throw new Error("SMTP mail transport is not configured.");
  }

  devOutbox.push(message);
  if (devOutbox.length > 50) devOutbox.shift();
  if (config.environment !== "test") {
    console.log(`📧 [dev mail] to=${message.to} subject="${message.subject}"\n${message.text}`);
  }
};
