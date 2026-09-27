import type * as SharingModule from 'expo-sharing';
import type { RefObject } from 'react';
import { Platform, Share, View } from 'react-native';
import type * as ViewShotModule from 'react-native-view-shot';

import { DailyProgressDay, formatDailyTime } from '../game/dailyProgress';
import { AppLanguage, t } from './locale';

/** Width of the shared picture in pixels: sharp in any chat, still light to send. */
const TICKET_IMAGE_WIDTH = 1080;

/** What a shared daily result says, as a picture or as text. */
export type DailyShare = {
  date: string;
  /** The last seven days, ending with the shared date. */
  days: readonly DailyProgressDay[];
  durationMs: number;
  language: AppLanguage;
  streak: number;
};

/** The week as coloured squares, oldest day first: green when solved. */
export function dailyWeekSquares(days: readonly DailyProgressDay[]): string {
  return days.map((day) => (day.status === 'completed' ? '🟩' : '⬜')).join('');
}

/** Plain-text share, for when the ticket picture cannot be made. */
export function dailyShareMessage(share: DailyShare): string {
  return t(share.language, 'shareDailyRecap', {
    dateSuffix: ` (${share.date})`,
    duration: formatDailyTime(share.durationMs),
    streak: share.streak,
    streakUnit: t(share.language, share.streak === 1 ? 'day' : 'days'),
    week: dailyWeekSquares(share.days),
  });
}

/**
 * Loaded on first use only, like the reminders' notifications module: a
 * native module missing from the running build must not break the app at
 * launch, only turn the share back into text.
 */
function loadTicketModules(): { Sharing: typeof SharingModule; ViewShot: typeof ViewShotModule } {
  return {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Sharing: require('expo-sharing') as typeof SharingModule,
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ViewShot: require('react-native-view-shot') as typeof ViewShotModule,
  };
}

async function shareTicketPicture(ticket: View, title: string): Promise<void> {
  const { Sharing, ViewShot } = loadTicketModules();
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Partage de fichiers indisponible.');
  }
  const uri = await ViewShot.captureRef(ticket, {
    format: 'png',
    result: 'tmpfile',
    width: TICKET_IMAGE_WIDTH,
  });
  await Sharing.shareAsync(uri, { dialogTitle: title, mimeType: 'image/png', UTI: 'public.png' });
}

/**
 * Shares the daily result as a picture of the `ticket` view, or as text when
 * there is no ticket, no native module, or the picture fails for any reason.
 */
export async function shareDailyResult(
  share: DailyShare,
  ticket?: RefObject<View | null>,
): Promise<void> {
  const title = t(share.language, 'shareDailyTitle');
  const view = ticket?.current;
  if (view && (Platform.OS === 'android' || Platform.OS === 'ios')) {
    try {
      await shareTicketPicture(view, title);
      return;
    } catch {
      // The picture is a bonus: the text below still carries the result.
    }
  }
  await Share.share({ title, message: dailyShareMessage(share) });
}
