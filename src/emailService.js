import nodemailer from "nodemailer";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const REQUIRED_SMTP_KEYS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"];

let transporter;

function readConfig() {
  const missing = REQUIRED_SMTP_KEYS.filter((key) => !process.env[key]);
  const port = Number.parseInt(process.env.SMTP_PORT ?? "", 10);
  const secureValue = process.env.SMTP_SECURE?.toLowerCase();

  return {
    enabled: missing.length === 0 && Number.isFinite(port),
    missing: Number.isFinite(port) ? missing : [...missing, "SMTP_PORT"],
    host: process.env.SMTP_HOST,
    port,
    secure: secureValue ? secureValue === "true" : port === 465,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM ?? process.env.SMTP_USER,
  };
}

function getTransporter() {
  const config = readConfig();

  if (!config.enabled) {
    return null;
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.pass,
      },
    });
  }

  return transporter;
}

export function getEmailStatus() {
  const config = readConfig();

  return {
    enabled: config.enabled,
    missing: [...new Set(config.missing)],
    from: config.enabled ? config.from : null,
  };
}

export function assertEmailAddress(email, label) {
  if (!email || typeof email !== "string" || !EMAIL_PATTERN.test(email.trim())) {
    const error = new Error(`${label} precisa ser um email válido.`);
    error.statusCode = 400;
    throw error;
  }

  return email.trim();
}

export async function sendSheetEmails({ playerEmail, masterEmail, fileName, pdfBuffer }) {
  const mailer = getTransporter();
  const status = getEmailStatus();

  if (!mailer) {
    const error = new Error(`SMTP não configurado. Variáveis faltando: ${status.missing.join(", ")}.`);
    error.statusCode = 503;
    throw error;
  }

  const recipients = [
    { role: "jogador", email: playerEmail },
    { role: "mestre", email: masterEmail },
  ];

  await Promise.all(
    recipients.map(({ role, email }) =>
      mailer.sendMail({
        from: status.from,
        to: email,
        subject: `Ficha D&D - ${fileName}`,
        text: [
          "O PDF preenchido da ficha D&D segue em anexo.",
          "",
          `Destino: ${role}`,
          `Arquivo: ${fileName}`,
        ].join("\n"),
        attachments: [
          {
            filename: fileName,
            content: pdfBuffer,
            contentType: "application/pdf",
          },
        ],
      }),
    ),
  );
}
