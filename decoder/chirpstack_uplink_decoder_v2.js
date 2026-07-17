/**
 * ChirpStack v4: Codec for decoding uplinks (payload v2.0.0).
 *
 * Configure this codec in the ChirpStack device profile IBEE_SENSOR_V2.
 *
 * Binary layout (17 bytes, big-endian):
 * [0] version = 2
 * [1..2] temperature in centi-degrees Celsius (signed int16)
 * [3..4] humidity in centi-percent (unsigned int16)
 * [5] sound level (unsigned byte)
 * [6] door state: 0 closed, 1 open
 * [7..10] latitude in microdegrees (signed int32)
 * [11..14] longitude in microdegrees (signed int32)
 * [15..16] battery voltage in millivolts (unsigned int16)
 */

function bytesToInt16BE(b1, b2) {
  let value = (b1 << 8) | b2;
  if (value & 0x8000) value -= 0x10000;
  return value;
}

function bytesToUint16BE(b1, b2) {
  return (b1 << 8) | b2;
}

function bytesToInt32BE(b1, b2, b3, b4) {
  return ((b1 << 24) | (b2 << 16) | (b3 << 8) | b4) | 0;
}

function decodeUplink(input) {
  const bytes = input.bytes || [];
  if (bytes.length < 17) {
    return { errors: ["payload too short"] };
  }

  if (bytes[0] !== 2) {
    return { errors: ["unsupported payload version: " + bytes[0]] };
  }IBEE_SENSOR_V2

  const temperatureRaw = bytesToInt16BE(bytes[1], bytes[2]);
  const humidityRaw = bytesToUint16BE(bytes[3], bytes[4]);
  const latitudeRaw = bytesToInt32BE(bytes[7], bytes[8], bytes[9], bytes[10]);
  const longitudeRaw = bytesToInt32BE(bytes[11], bytes[12], bytes[13], bytes[14]);
  const batteryRaw = bytesToUint16BE(bytes[15], bytes[16]);

  return {
    data: {
      temperature_c: temperatureRaw === -32768 ? null : temperatureRaw / 100.0,
      humidity_pct: humidityRaw === 65535 ? null : humidityRaw / 100.0,
      sound_level: bytes[5],
      door_open: !!bytes[6],
      gps_lat: latitudeRaw === 0x7fffffff ? null : latitudeRaw / 1e6,
      gps_lng: longitudeRaw === 0x7fffffff ? null : longitudeRaw / 1e6,
      battery_v: batteryRaw === 65535 ? null : batteryRaw / 1000.0,
    },
  };
}
