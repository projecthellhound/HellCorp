// Email service. Outbound mail goes to the lab's local SMTP sink (SMTP_HOST), never the internet.
// VULNERABLE: SMTP/header injection — messages are assembled by string concatenation and handed to a
// sendmail -t style delivery step that takes its recipients from the header block.
const nodemailer = require('nodemailer');

let transporter = null;

async function initMailer() {
  try {
    if (process.env.SMTP_HOST) {
      transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT) || 25,
        secure: false,
        ignoreTLS: true,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
      });
    } else {
      transporter = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
    }
    console.log('[MAIL] Email service initialized');
  } catch (err) {
    console.error('[MAIL] Failed to initialize:', err.message);
  }
}

// Mimics `sendmail -t`: To/Cc/Bcc recipients are read out of the message headers themselves and the
// Bcc header is dropped before delivery. This is what makes CR/LF in a header value dangerous.
function deliverRaw(raw) {
  const split = raw.search(/\r?\n\r?\n/);
  const head = split < 0 ? raw : raw.slice(0, split);
  const body = split < 0 ? '' : raw.slice(split).replace(/^\r?\n\r?\n/, '');
  const rcpt = [];
  const kept = [];
  let from = 'noreply@hellcorp.onion';
  for (const line of head.split(/\r?\n/)) {
    const m = /^(to|cc|bcc|from):\s*(.*)$/i.exec(line);
    if (m) {
      const addrs = m[2].match(/[^<>\s,;"]+@[^<>\s,;"]+/g) || [];
      if (m[1].toLowerCase() === 'from') { if (addrs[0]) from = addrs[0]; }
      else rcpt.push(...addrs);
      if (m[1].toLowerCase() === 'bcc') continue;
    }
    kept.push(line);
  }
  if (!rcpt.length) return Promise.reject(new Error('No recipients defined'));
  return transporter.sendMail({ envelope: { from, to: rcpt }, raw: kept.join('\r\n') + '\r\n\r\n' + body });
}

// VULNERABLE: Host Header Injection in the reset link; recipient header built from user input
async function sendResetEmail(toEmail, token, hostHeader) {
  if (!transporter) await initMailer();
  const resetLink = `http://${hostHeader}/reset?token=${token}`;
  const html = `<div style="background:#0a0a0a;color:#f0ece4;padding:40px;font-family:monospace;">
<h1 style="color:#ff1a1a;font-size:28px;">HELL<span style="color:#f0ece4;">CORP</span></h1>
<p>A password reset was requested for your account.</p>
<p>Click the link below to reset your password:</p>
<a href="${resetLink}" style="color:#ff1a1a;">${resetLink}</a>
<p style="color:#666;margin-top:20px;font-size:11px;">If you didn't request this, ignore this email.</p>
</div>`;
  const raw = [
    'From: HellCorp Support <noreply@hellcorp.onion>',
    `To: ${toEmail}`,                                   // VULNERABLE: no CR/LF filtering
    'Subject: Password Reset - HellCorp',
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=utf-8',
    '', html
  ].join('\r\n');
  try {
    const info = await deliverRaw(raw);
    console.log('[MAIL] Reset email sent:', info.messageId);
    return { success: true, messageId: info.messageId, previewUrl: null };
  } catch (err) {
    console.error('[MAIL] Send error:', err.message);
    return { success: false, error: err.message };
  }
}

// VULNERABLE: SMTP Injection in the subject and sender (header concatenation)
async function sendContactEmail(fromEmail, subject, message, sellerEmail) {
  if (!transporter) await initMailer();
  const raw = [
    `From: ${fromEmail}`,
    `To: ${sellerEmail}`,
    `Subject: ${subject}`,                              // VULNERABLE: no CR/LF filtering
    'X-HellCorp-Origin: marketplace',
    'Content-Type: text/plain; charset=utf-8',
    '', message
  ].join('\r\n');
  try {
    const info = await deliverRaw(raw);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

module.exports = { initMailer, sendResetEmail, sendContactEmail };
