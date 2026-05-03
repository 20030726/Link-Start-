import { describe, expect, it } from 'vitest';
import {
  applyAliases,
  buildEndpointActionDefinitions,
  createEndpointCommandFromInput,
  getEndpointSignalLabel,
  sanitizeCommandInput,
} from './client-utils.js';

describe('client utils', () => {
  it('builds endpoint actions from capabilities', () => {
    const actions = buildEndpointActionDefinitions({
      capabilities: ['device.ping', 'led.set', 'esp32.lcd.print'],
    });

    expect(actions.map((action) => action.id)).toEqual(['ping', 'led-on', 'led-off', 'lcd-print']);
  });

  it('creates a typed endpoint command from user input', () => {
    const command = createEndpointCommandFromInput(
      'device-1',
      'esp32.lcd.print Hello',
      new Date('2026-05-03T00:00:00.000Z'),
    );

    expect(command).toEqual({
      id: 'cmd-1777766400000',
      endpointId: 'device-1',
      name: 'esp32.lcd.print',
      payload: { text: 'Hello' },
      createdAt: '2026-05-03T00:00:00.000Z',
    });
  });

  it('sanitizes pasted command input', () => {
    expect(sanitizeCommandInput('led.set on\n\t')).toBe('led.set on ');
  });

  it('applies aliases without mutating ids', () => {
    expect(applyAliases([{ id: 'a', name: 'Alpha' }], { a: 'Bravo' })).toEqual([
      { id: 'a', name: 'Bravo' },
    ]);
  });

  it('describes endpoint signal labels', () => {
    expect(getEndpointSignalLabel({ status: 'online' }, { uptimeSec: 9, health: 'nominal' }, 1)).toBe(
      '<< ACTIVE 9s',
    );
  });
});
