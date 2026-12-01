import {readFile} from 'node:fs/promises';
import {Pool} from 'pg';
import {getMigrations} from 'better-auth/db/migration';
import {authOptions,pool} from '../server/auth.js';
const db=new Pool({connectionString:process.env.DATABASE_URL_UNPOOLED,max:1});
try{const plan=await getMigrations(authOptions('http://localhost:5173',db));await plan.runMigrations();await db.query(await readFile(new URL('../migrations/001-multiplayer.sql',import.meta.url),'utf8'));console.log('Card-game auth and tables ready.');}finally{await db.end();await pool.end();}
