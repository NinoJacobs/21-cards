import {readFile,readdir} from 'node:fs/promises';
import {Pool} from 'pg';
import {getMigrations} from 'better-auth/db/migration';
import {authOptions,pool} from '../server/auth.js';
const db=new Pool({connectionString:process.env.DATABASE_URL_UNPOOLED,max:1});
try{const plan=await getMigrations(authOptions('http://localhost:5173',db));await plan.runMigrations();for(const file of (await readdir(new URL('../migrations/',import.meta.url))).filter(file=>file.endsWith('.sql')).sort())await db.query(await readFile(new URL(`../migrations/${file}`,import.meta.url),'utf8'));console.log('Card-game auth and tables ready.');}finally{await db.end();await pool.end();}
