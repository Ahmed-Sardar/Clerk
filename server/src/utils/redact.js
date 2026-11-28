export const redactSensitiveText = (value) => {
  let text = String(value);
  const secrets = ['GEMINI_API_KEY', 'JWT_SECRET', 'MONGO_URI', 'MONGODB_URI']
    .map(name => process.env[name]).filter(secret => secret && secret.length >= 8);
  if (process.env.GEMINI_MODEL && !/^gemini-/.test(process.env.GEMINI_MODEL)) secrets.push(process.env.GEMINI_MODEL);
  for (const secret of secrets) text = text.replaceAll(secret, '[REDACTED]');
  return text;
};
