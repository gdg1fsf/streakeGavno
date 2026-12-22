import {readFileSync,writeFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline/promises'
const rl=createInterface({input:process.stdin,output:process.stdout})
const run=(cmd,input)=>execFileSync('npx',['--yes','wrangler@4',...cmd.split(' ')],{shell:process.platform==='win32',stdio:[input?'pipe':'inherit','inherit','inherit'],input})
try{
 execFileSync('java',['-version'],{stdio:'inherit'})
 run('login')
 const file='wrangler.jsonc',config=JSON.parse(readFileSync(file,'utf8'))
 if(config.d1_databases[0].database_id==='REPLACE_ID'){
  if((await rl.question('Создать базу streake? [Y/n] ')).trim().toLowerCase()!=='n')run('d1 create streake')
  const id=(await rl.question('Вставьте database_id базы streake без кавычек > ')).trim()
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))throw Error('Неверный database_id')
  config.d1_databases[0].database_id=id
  writeFileSync(file,JSON.stringify(config,null,2))
 }
 run('d1 execute streake --remote --file=schema.sql --yes')
 run('deploy')
 const host=(await rl.question('Вставьте HTTPS-адрес из вывода deploy > ')).trim()
 if(!/^https:\/\/[a-z0-9.-]+\/?$/i.test(host))throw Error('Нужен URL сервера')
 const token=randomBytes(32).toString('hex')
 run('secret put ADMIN_TOKEN',token)
 console.log('Сохраните новый токен панели в менеджере паролей. Он показывается один раз.\n'+token)
 execFileSync('java',['Build.java',host],{stdio:'inherit'})
 console.log('Панель открывается по адресу '+host)
}finally{rl.close()}
