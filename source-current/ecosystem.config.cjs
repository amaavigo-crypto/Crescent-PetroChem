// PM2: pm2 start ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [{
    name: 'crescent-petrochem',
    script: 'server/prod.mjs',
    cwd: __dirname,
    instances: 1,
    exec_mode: 'fork',
    max_memory_restart: '400M',
    env: { NODE_ENV: 'production' },
    out_file: './logs/out.log',
    error_file: './logs/error.log',
    time: true,
  }],
};
