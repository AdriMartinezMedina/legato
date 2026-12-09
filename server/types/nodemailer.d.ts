// nodemailer 10 no publica tipos; solo se usa createTransport(url).sendMail() en server/utils/mail.ts
declare module 'nodemailer' {
  const nodemailer: {
    createTransport(url: string): { sendMail(message: object): Promise<unknown> }
  }
  export default nodemailer
}
