import logger from '../config/logger';

const sendEmail = async (to: string, subject: string, htmlContent: string) => {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY || '',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'Chat API', email: process.env.EMAIL_FROM || 'noreply@ittisafur.com' },
      to: [{ email: to }],
      subject,
      htmlContent,
    }),
  });

  if (!response.ok) {
    throw new Error(`Brevo responded with ${response.status}`);
  }
};

export const sendVerificationEmail = async (email: string, token: string) => {
  const verificationUrl = `${process.env.API_URL || 'http://localhost:3000'}/api/auth/verify-email?token=${token}`;

  // Without a Brevo key, print the link so sign-up still works on a local machine
  if (!process.env.BREVO_API_KEY && process.env.NODE_ENV !== 'production') {
    logger.info(`Verification link: ${verificationUrl}`);
    return;
  }

  try {
    await sendEmail(
      email,
      'Email Verification',
      `
      <h1>Email Verification</h1>
      <p>Please click on the link below to verify your email address:</p>
      <a href="${verificationUrl}">Verify Email</a>
      <p>If you did not request this verification, please ignore this email.</p>
    `,
    );
    logger.info('Verification email sent');
  } catch (error) {
    // Only the reason is logged: the request holds the API key and the verification link
    logger.error(`Verification email failed: ${error instanceof Error ? error.message : error}`);
    throw new Error('Failed to send verification email');
  }
};
