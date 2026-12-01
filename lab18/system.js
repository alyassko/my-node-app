const os = require('node:os');

const group = process.env.LAB_GROUP || '478';
const gb = (bytes) => (bytes / 1024 ** 3).toFixed(2);
const platforms = { win32: 'Windows', linux: 'Linux', darwin: 'macOS' };

function systemInfo() {
  const platform = os.platform();
  return {
    platform, type: os.type(), arch: os.arch(), release: os.release(),
    hostname: os.hostname(), uptime: Math.floor(os.uptime()),
    platformMessage: platforms[platform] ? 'Вы работаете в ' + platforms[platform] : 'Неизвестная платформа',
  };
}

function memoryInfo(total = os.totalmem(), free = os.freemem()) {
  return { total, free, used: total - free, freePercent: total ? free / total * 100 : 0 };
}

function resourcesInfo() {
  const cpus = os.cpus();
  return {
    cores: cpus.length, model: cpus[0]?.model ?? 'Недоступно',
    speeds: cpus.map(({ speed }) => speed),
    averageSpeed: cpus.length ? cpus.reduce((sum, cpu) => sum + cpu.speed, 0) / cpus.length : 0,
    memory: memoryInfo(),
    load: os.platform() === 'win32' ? null : os.loadavg(),
  };
}

function maskMac(mac) {
  return mac ? mac.replace(/^((?:[^:]+:){2}[^:]+)(?::[^:]+){3}$/, '$1:**:**:**') : 'Недоступно';
}

function networkInfo() {
  const interfaces = Object.entries(os.networkInterfaces()).map(([name, entries]) => ({
    name,
    addresses: entries.map(({ family, address, mac, internal }) => ({ family, address, mac: maskMac(mac), internal })),
  }));
  const primary = interfaces.flatMap(({ name, addresses }) => addresses.map((address) => ({ name, ...address })))
    .find(({ family, internal }) => (family === 'IPv4' || family === 4) && !internal) ?? null;
  const user = os.userInfo();
  return { interfaces, primary, user, root: user.uid === 0 };
}

function snapshot() {
  return { timestamp: new Date().toISOString(), group, system: systemInfo(), resources: resourcesInfo(), network: networkInfo() };
}

function cpuTimes(cores = os.cpus()) {
  return cores.reduce(({ idle, total }, { times }) => ({
    idle: idle + times.idle,
    total: total + Object.values(times).reduce((sum, time) => sum + time, 0),
  }), { idle: 0, total: 0 });
}

function cpuUsage(previous, current) {
  const total = current.total - previous.total;
  const busy = total - (current.idle - previous.idle);
  return total > 0 ? Math.min(100, Math.max(0, busy / total * 100)) : 0;
}

function warnings(cpu, freePercent) {
  const notices = [];
  if (cpu > 80) notices.push('Критическая загрузка CPU: ' + cpu.toFixed(1) + '%');
  else if (cpu > 50) notices.push('Загрузка CPU: ' + cpu.toFixed(1) + '%');
  if (freePercent < 10) notices.push('Свободно менее 10% памяти: ' + freePercent.toFixed(1) + '%');
  return notices;
}

module.exports = { group, gb, systemInfo, memoryInfo, resourcesInfo, maskMac, networkInfo, snapshot, cpuTimes, cpuUsage, warnings };
