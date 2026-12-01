// Gera o APK. Sem o google-services.json o app sai sem alertas (o plugin de
// push derrubaria o app); com ele, os alertas do Firebase ligam sozinhos.
//   npm run apk          (debug)
const { execSync } = require('child_process')
const { existsSync, writeFileSync } = require('fs')
const { join } = require('path')

const firebase = existsSync(join(__dirname, 'android/app/google-services.json'))
writeFileSync(join(__dirname, 'www/config.js'), `window.IRIS_FIREBASE = ${firebase}\n`)
console.log(firebase ? 'Com Firebase: alertas ligados.' : 'Sem google-services.json: APK sem alertas.')
execSync('npx cap sync android', { cwd: __dirname, stdio: 'inherit' })
if (process.argv[2] === 'sync') process.exit(0)
execSync(`"${join(__dirname, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')}" assembleDebug`, {
  cwd: join(__dirname, 'android'),
  stdio: 'inherit',
  shell: true
})
console.log('APK:', join(__dirname, 'android/app/build/outputs/apk/debug/app-debug.apk'))
