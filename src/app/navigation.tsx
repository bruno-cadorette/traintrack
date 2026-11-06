import {
  createNavigationContainerRef,
  NavigationContainer,
  NavigatorScreenParams,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { AchievementsScreen } from '../screens/AchievementsScreen';
import { CampaignScreen } from '../screens/CampaignScreen';
import { DailySummaryScreen } from '../screens/DailySummaryScreen';
import { GameScreen } from '../screens/GameScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LeaderboardScreen } from '../screens/LeaderboardScreen';
import { DailyArchiveScreen } from '../screens/DailyArchiveScreen';
import { FreePlayScreen } from '../screens/FreePlayScreen';
import { ShopScreen } from '../screens/ShopScreen';
import { StampBookScreen } from '../screens/StampBookScreen';
import { StatsScreen } from '../screens/StatsScreen';
import { TutorialScreen } from '../screens/TutorialScreen';

export type RootStackParamList = {
  Home: undefined;
  Campaign: undefined;
  Game: {
    // Weekly games pass the ISO week key (`2026-W39`) as their date.
    mode: 'campaign' | 'daily' | 'archive' | 'weekly' | 'free' | 'hell';
    puzzleId: string;
    date?: string;
  };
  DailySummary: {
    date: string;
    puzzleId: string;
    durationMs: number;
  };
  Tutorial: undefined;
  DailyArchive: undefined;
  Stats: undefined;
  Shop: undefined;
  Achievements: undefined;
  StampBook: undefined;
  FreePlay: undefined;
  Leaderboard: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

/** Lets overlays drawn outside the navigator, like achievement banners, open a screen. */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export function AppNavigation() {
  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        initialRouteName="Home"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          // Screens left underneath (home, campaign map) otherwise redraw on
          // every saved move while the player is in a puzzle.
          freezeOnBlur: true,
        }}
      >
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Campaign" component={CampaignScreen} />
        <Stack.Screen name="Game" component={GameScreen} />
        <Stack.Screen name="DailySummary" component={DailySummaryScreen} />
        <Stack.Screen name="Tutorial" component={TutorialScreen} />
        <Stack.Screen name="DailyArchive" component={DailyArchiveScreen} />
        <Stack.Screen name="Stats" component={StatsScreen} />
        <Stack.Screen name="Shop" component={ShopScreen} />
        <Stack.Screen name="Achievements" component={AchievementsScreen} />
        <Stack.Screen name="StampBook" component={StampBookScreen} />
        <Stack.Screen name="FreePlay" component={FreePlayScreen} />
        <Stack.Screen name="Leaderboard" component={LeaderboardScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export type RootNavigationParams = NavigatorScreenParams<RootStackParamList>;
