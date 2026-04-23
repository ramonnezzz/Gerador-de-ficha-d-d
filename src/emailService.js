import nodemailer from "nodemailer";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const REQUIRED_SMTP_KEYS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"];

let transporter;

function isEnabled(value) {
  return ["1", "true", "yes", "sim"].includes(String(value ?? "").toLowerCase());
}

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
    allowCustomFrom: isEnabled(process.env.MAIL_ALLOW_CUSTOM_FROM),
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
    allowCustomFrom: config.allowCustomFrom,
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

export function normalizeSenderName(name) {
  return String(name ?? "")
    .normalize("NFKC")
    .replace(/[\r\n<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

function buildSenderHeaders({ config, senderName, senderEmail }) {
  if (!senderEmail) {
    return {
      from: config.from,
    };
  }

  const name = senderName || senderEmail;
  const userAddress = config.user;

  return {
    from: config.allowCustomFrom
      ? { name, address: senderEmail }
      : { name, address: userAddress },
    replyTo: { name, address: senderEmail },
  };
}

export async function sendSheetEmails({ playerEmail, masterEmail, senderName, senderEmail, fileName, pdfBuffer }) {
  const mailer = getTransporter();
  const status = getEmailStatus();
  const config = readConfig();

  if (!mailer) {
    const error = new Error(`SMTP não configurado. Variáveis faltando: ${status.missing.join(", ")}.`);
    error.statusCode = 503;
    throw error;
  }

  const senderHeaders = buildSenderHeaders({
    config,
    senderName,
    senderEmail,
  });
  const recipients = [
    { role: "jogador", email: playerEmail },
    { role: "mestre", email: masterEmail },
  ];

  await Promise.all(
    recipients.map(({ role, email }) =>
      mailer.sendMail({
        ...senderHeaders,
        to: email,
        subject: `Ficha D&D - ${fileName}`,
        text: [
          "O PDF preenchido da ficha D&D segue em anexo.",
          "",
          senderEmail ? `Remetente: ${senderName || senderEmail} <${senderEmail}>` : null,
          `Destino: ${role}`,
          `Arquivo: ${fileName}`,
        ].filter(Boolean).join("\n"),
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
