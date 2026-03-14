const { BedrockRuntimeClient, ConverseCommand } = require('@aws-sdk/client-bedrock-runtime');

const REGION = process.env.AWS_REGION || 'us-east-1';

// Setup basic Bedrock configuration
// The AWS SDK will automatically pick up AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, 
// and AWS_SESSION_TOKEN from process.env
const bedrockClient = new BedrockRuntimeClient({ region: REGION });

/**
 * Invokes Claude using the Bedrock Runtime Converse API.
 * @param {string} prompt - The user prompt to send to the model.
 * @param {string} [systemPrompt=''] - Optional system prompt to instruct the model.
 * @param {string} [modelId] - The specific Bedrock Claude model ID to use.
 * @returns {Promise<string>} - The LLM response text.
 */
async function invokeClaude(prompt, systemPrompt = '', modelId = process.env.BEDROCK_MODEL_ID || 'global.anthropic.claude-sonnet-4-6') {
  const conversation = [
    {
      role: 'user',
      content: [{ text: prompt }],
    }
  ];

  const payload = {
    modelId: modelId,
    messages: conversation,
    inferenceConfig: { maxTokens: 4096 },
  };

  if (systemPrompt) {
    payload.system = [{ text: systemPrompt }];
  }

  const command = new ConverseCommand(payload);

  try {
    const response = await bedrockClient.send(command);
    const responseText = response.output.message.content[0].text;
    return responseText;
  } catch (error) {
    console.error('[LLM Error]', error);
    throw error;
  }
}

module.exports = { bedrockClient, invokeClaude };
