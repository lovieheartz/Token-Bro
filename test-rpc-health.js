const { Connection } = require('@solana/web3.js');
const mainnetRpc = 'https://api.mainnet-beta.solana.com';
const customRpc = 'https://your-custom-rpc.com'; // Replace with actual RPC URL

async function testRpcHealth(rpcUrl) {
  try {
    const start = Date.now();
    const connection = new Connection(rpcUrl);
    const version = await connection.getVersion();
    const latency = Date.now() - start;
    
    console.log(`RPC: ${rpcUrl}`);
    console.log(`Version: ${version['solana-core']}`);
    console.log(`Latency: ${latency}ms`);
    return { healthy: true, latency };
  } catch (error) {
    console.error(`RPC health check failed for ${rpcUrl}:`, error.message);
    return { healthy: false, error: error.message };
  }
}

(async () => {
  console.log('Testing Mainnet RPC health...');
  const mainnetResult = await testRpcHealth(mainnetRpc);
  
  console.log('\nTesting Custom RPC health...');
  const customResult = await testRpcHealth(customRpc);
  
  console.log('\nSummary:');
  console.log(`Mainnet: ${mainnetResult.healthy ? '✅' : '❌'} ${mainnetResult.latency}ms`);
  console.log(`Custom: ${customResult.healthy ? '✅' : '❌'} ${customResult.latency}ms`);
})();