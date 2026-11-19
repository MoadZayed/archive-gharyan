import nodemailer from 'nodemailer';

// Create a generic transporter. 
// For production, these values should come from environment variables.
// Using Ethereal Email for development if no real credentials are provided.
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.ethereal.email',
  port: parseInt(process.env.SMTP_PORT || '587'),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER || 'leola.howell90@ethereal.email', // Replace with real generated ethereal or prod
    pass: process.env.SMTP_PASS || 'T4g2p6x8TzH59WpA2S',
  },
});

/**
 * Sends a password reset email
 * @param to Recipient email address
 * @param resetLink The full URL for resetting the password
 */
export async function sendResetEmail(to: string, resetLink: string) {
  try {
    const info = await transporter.sendMail({
      from: '"GITA Platform" <noreply@gita-archive.com>',
      to,
      subject: 'استعادة كلمة المرور - منصة الأرشيف الأكاديمي',
      text: `لقد طلبت استعادة كلمة المرور الخاصة بك.\n\nالرجاء الضغط على الرابط التالي لإعادة تعيين كلمة المرور:\n${resetLink}\n\nإذا لم تقم بهذا الطلب، يرجى تجاهل هذه الرسالة.\n\nالرابط صالح لمدة 15 دقيقة فقط.`,
      html: `
        <div dir="rtl" style="font-family: Arial, sans-serif; max-w-lg mx-auto p-6 bg-white rounded-lg shadow-sm border border-gray-100">
          <h2 style="color: #e91e63;">استعادة كلمة المرور</h2>
          <p style="font-size: 16px; color: #333;">لقد طلبت استعادة كلمة المرور الخاصة بك على منصة الأرشيف الأكاديمي.</p>
          <p style="font-size: 16px; color: #333;">الرجاء الضغط على الزر أدناه لإعادة تعيين كلمة المرور:</p>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${resetLink}" style="background-color: #e91e63; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">
              إعادة تعيين كلمة المرور
            </a>
          </div>
          
          <p style="font-size: 14px; color: #666;">إذا لم يعمل الزر، يمكنك نسخ الرابط التالي ولصقه في متصفحك:</p>
          <p style="font-size: 12px; color: #999; word-break: break-all;">${resetLink}</p>
          
          <hr style="border: 0; border-top: 1px solid #eee; margin: 30px 0;" />
          <p style="font-size: 12px; color: #999;">هذا الرابط صالح لمدة 15 دقيقة فقط.<br/>إذا لم تقم بهذا الطلب، يمكنك تجاهل هذه الرسالة بأمان ولن يتم تغيير كلمة المرور الخاصة بك.</p>
        </div>
      `,
    });

    console.log('Reset email sent: %s', info.messageId);
    
    // Log ethereal url if using ethereal
    if (process.env.SMTP_HOST === 'smtp.ethereal.email' || !process.env.SMTP_HOST) {
      console.log('Preview URL: %s', nodemailer.getTestMessageUrl(info));
    }
    
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending reset email:', error);
    throw error;
  }
}
