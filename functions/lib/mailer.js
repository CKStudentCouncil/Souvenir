import nodemailer from 'nodemailer'
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'

// SENDER_EMAIL and the AWS_* keys are set in functions/.env.cksc-merchandis
// (credentials.js). Read at call time, so importing this never throws.
export function senderEmail() {
  const email = (process.env.SENDER_EMAIL || '').trim()
  if (!email) throw new Error('Missing SENDER_EMAIL')
  return email
}

export function fromHeader() {
  return `"建國中學班聯會" <${senderEmail()}>`
}

const DEFAULT_SES_REGION = 'us-east-1'

function createSesClient() {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY

  return new SESv2Client({
    region: process.env.AWS_REGION || DEFAULT_SES_REGION,
    // Retrying a request whose response was lost can send the same message
    // twice. The mail queue (mailQueueCore.js) retries only explicit rejections.
    maxAttempts: 1,
    // Without the keys, the runtime's IAM role is used.
    ...(accessKeyId && secretAccessKey
      ? { credentials: { accessKeyId, secretAccessKey } }
      : {})
  })
}

// Sends through AWS SES. nodemailer >= 7 only accepts the SESv2 SDK:
// { sesClient, SendEmailCommand }.
export function createTransporter({ sesClient = createSesClient() } = {}) {
  return nodemailer.createTransport({
    SES: { sesClient, SendEmailCommand }
  })
}
