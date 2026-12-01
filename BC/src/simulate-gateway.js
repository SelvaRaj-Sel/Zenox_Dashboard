import mqtt from 'mqtt';

const BROKER_URL = 'mqtt://broker.emqx.io:1883';
const client = mqtt.connect(BROKER_URL);

console.log('Connecting to EMQX MQTT Broker...');

client.on('connect', () => {
  console.log('Connected! Sending simulated gateway telemetry...');

  // 1. Send simulated telemetry for Chennai Unit-1 (PLC-S7-1500)
  const chennaiTelemetry = {
    code: 'PLC-S7-1500',
    name: 'Chennai Unit-1',
    power: 44.8,
    voltage: 418.5,
    current: 840,
    frequency: 50.02,
    temperature: 49.1,
    status: 'online',
    timestamp: Date.now(),
  };

  client.publish('zenox/plants/PLC-S7-1500/telemetry', JSON.stringify(chennaiTelemetry), () => {
    console.log('Published telemetry to zenox/plants/PLC-S7-1500/telemetry');
  });

  // 2. Send simulated alarm for Madurai (PLC-S7-1200)
  const maduraiAlarm = {
    code: 'PLC-S7-1200',
    name: 'Madurai Solar & Grid Substation',
    alarm: 'PLC Comm Timeout: Node 0x2A unresponsive',
    status: 'fault',
    severity: 'critical',
    timestamp: Date.now(),
  };

  client.publish('zenox/plants/PLC-S7-1200/alarm', JSON.stringify(maduraiAlarm), () => {
    console.log('Published alarm to zenox/plants/PLC-S7-1200/alarm');
    setTimeout(() => {
      client.end();
      process.exit(0);
    }, 1000);
  });
});
