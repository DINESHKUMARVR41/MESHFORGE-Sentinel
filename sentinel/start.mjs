import {existsSync} from 'node:fs';
import {startPlatform} from './platform.mjs';
import {startSentinel} from './server.mjs';
if(existsSync('.env')&&process.loadEnvFile)process.loadEnvFile('.env');
const platform=await startPlatform();
const sentinel=await startSentinel();
console.log('MESHFORGE Sentinel: http://127.0.0.1:'+(process.env.SENTINEL_PORT||8780));
console.log('Independent fault lab: http://127.0.0.1:'+(process.env.OPERATOR_PORT||8782));
console.log('Telemetry GET only: http://127.0.0.1:'+(process.env.TELEMETRY_PORT||8781));
async function stop(){await sentinel.close();await platform.close();process.exit(0);}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
