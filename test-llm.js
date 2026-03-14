require('./shared/loader');
const { invokeClaude } = require('./shared/llm');

async function run() {
  console.log('Testing AWS Bedrock LLM Integration...');
  
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
    console.log('⚠️ AWS credentials missing in .env');
    console.log('Please ensure AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are added to the .env file.');
    return;
  }

  if (process.env.AWS_ACCESS_KEY_ID.startsWith('ASIA') && !process.env.AWS_SESSION_TOKEN) {
    console.log('⚠️ Temporary AWS credentials detected (ASIA...) but missing AWS_SESSION_TOKEN');
    console.log('When using SSO or STS temporary credentials, you MUST also provide the AWS_SESSION_TOKEN in the .env file.');
    return;
  }

  
  try {
    const prompt = 'Hello from Amazon Bedrock! Can you confirm you are receiving this?';
    console.log(`Sending Prompt: "${prompt}"\n`);
    
    const response = await invokeClaude(prompt);
    
    console.log('✅ Response Received:');
    console.log(response);
  } catch (err) {
    console.error('❌ Failed to invoke Claude:', err.message);
  }
}

run();
