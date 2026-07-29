/**
 * ChirpStack v4: Codec for decoding uplinks (payload v1.0.0).
 *
 * Configure in ChirpStack:
 * - Device-profile: Payload codec = JavaScript
 * - Uplink codec: paste this file
 *
 * Binary layout (8 bytes, big-endian):
 * [0] version = 1
 * [1..2] temperature in centi-degrees Celsius (signed int16)
 * [3..4] humidity in centi-percent (unsigned int16)
 * [5] door state: 0 closed, 1 open
 * [6..7] battery voltage in millivolts (unsigned int16)
 *
 * Output keys: temperature_c, humidity_pct, door_open, battery_v
 */

function bytesToInt16BE(b1, b2) {
  let v = (b1 << 8) | b2;
  if (v & 0x8000) v = v - 0x10000;
  return v;
}

function bytesToUint16BE(b1, b2) {
  return (b1 << 8) | b2;
}

function decodeUplink(input) {
  const bytes = input.bytes || [];
  if (bytes.length < 8) {
    return { errors: ["payload too short"] };
  }

  const version = bytes[0];
  if (version !== 1) {
    return { errors: ["unsupported payload version: " + version] };
  }

  const tempRaw = bytesToInt16BE(bytes[1], bytes[2]);
  const humRaw = bytesToUint16BE(bytes[3], bytes[4]);
  const door = bytes[5];
  const battRaw = bytesToUint16BE(bytes[6], bytes[7]);

  const data = {
    payload_version: "1.0.0",
    temperature_c: tempRaw === -32768 ? null : tempRaw / 100.0,
    humidity_pct: humRaw === 65535 ? null : humRaw / 100.0,
    door_open: !!door,
    battery_v: battRaw === 65535 ? null : battRaw / 1000.0,
  };

  return { data: data };
}
