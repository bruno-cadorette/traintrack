import * as Sharing from 'expo-sharing';
import { Platform, Share, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { DailyShare, dailyShareMessage, dailyWeekSquares, shareDailyResult } from '../../src/app/shareDaily';
import { ticketSerial } from '../../src/components/ShareTicket';
import { getDailyProgressSummary } from '../../src/game/dailyProgress';

const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction } as never);
const ticket = { current: {} as View };

function dailyShare(language: DailyShare['language'] = 'fr'): DailyShare {
  const summary = getDailyProgressSummary(
    {
      '2026-09-21': 'daily-2026-09-21',
      '2026-09-23': 'daily-2026-09-23',
      '2026-09-24': 'daily-2026-09-24',
      '2026-09-25': 'daily-2026-09-25',
      '2026-09-26': 'daily-2026-09-26',
    },
    {},
    '2026-09-26',
  );
  return {
    date: '2026-09-26',
    days: summary.days,
    durationMs: 125000,
    language,
    streak: summary.currentStreak,
  };
}

beforeEach(() => {
  share.mockClear();
  jest.mocked(captureRef).mockClear();
  jest.mocked(Sharing.isAvailableAsync).mockClear();
  jest.mocked(Sharing.shareAsync).mockClear();
});

describe('dailyShareMessage', () => {
  it('sums up the day with the time, the streak and the week in squares', () => {
    expect(dailyWeekSquares(dailyShare().days)).toBe('⬜🟩⬜🟩🟩🟩🟩');
    expect(dailyShareMessage(dailyShare())).toBe(
      'TrainTrack · puzzle du jour (2026-09-26)\n🚂 02:05 · 🔥 4 jours\n⬜🟩⬜🟩🟩🟩🟩',
    );
    expect(dailyShareMessage(dailyShare('en'))).toBe(
      'TrainTrack · daily puzzle (2026-09-26)\n🚂 02:05 · 🔥 4 days\n⬜🟩⬜🟩🟩🟩🟩',
    );
  });

  it('says a single day in the singular', () => {
    const lone = { ...dailyShare('en'), streak: 1 };
    expect(dailyShareMessage(lone)).toContain('🔥 1 day\n');
  });
});

describe('ticketSerial', () => {
  it('prints the same number for a given day and another for the next', () => {
    expect(ticketSerial('2026-09-26')).toMatch(/^260926-\d{4}$/);
    expect(ticketSerial('2026-09-26')).toBe(ticketSerial('2026-09-26'));
    expect(ticketSerial('2026-09-27').slice(-4)).not.toBe(ticketSerial('2026-09-26').slice(-4));
  });
});

describe('shareDailyResult', () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
  });

  it('shares a picture of the ticket when it can', async () => {
    await shareDailyResult(dailyShare(), ticket);

    expect(captureRef).toHaveBeenCalledWith(ticket.current, {
      format: 'png',
      result: 'tmpfile',
      width: 1080,
    });
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/ticket.png', {
      dialogTitle: 'Puzzle du jour TrainTrack',
      mimeType: 'image/png',
      UTI: 'public.png',
    });
    expect(share).not.toHaveBeenCalled();
  });

  it('shares the text when files cannot be shared or there is no ticket', async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValueOnce(false);
    await shareDailyResult(dailyShare(), ticket);
    await shareDailyResult(dailyShare());

    expect(captureRef).not.toHaveBeenCalled();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(share).toHaveBeenCalledTimes(2);
    expect(share).toHaveBeenLastCalledWith({
      title: 'Puzzle du jour TrainTrack',
      message: dailyShareMessage(dailyShare()),
    });
  });

  it('shares the text when the native modules are missing, as in Expo Go', async () => {
    jest.mocked(Sharing.isAvailableAsync).mockRejectedValueOnce(new Error('Cannot find native module'));
    await shareDailyResult(dailyShare(), ticket);

    expect(share).toHaveBeenCalledTimes(1);
  });

  it('keeps to text on the web', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    await shareDailyResult(dailyShare(), ticket);

    expect(Sharing.isAvailableAsync).not.toHaveBeenCalled();
    expect(share).toHaveBeenCalledTimes(1);
  });
});
