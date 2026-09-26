import {
  NavigationContainer,
  NavigatorScreenParams,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { CampaignScreen } from '../screens/CampaignScreen';
import { DailySummaryScreen } from '../screens/DailySummaryScreen';
import { GameScreen } from '../screens/GameScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { DailyArchiveScreen } from '../screens/DailyArchiveScreen';
import { ShopScreen } from '../screens/ShopScreen';
import { StatsScreen } from '../screens/StatsScreen';
import { TutorialScreen } from '../screens/TutorialScreen';

export type RootStackParamList = {
  Home: undefined;
  Campaign: undefined;
  Game: {
    mode: 'campaign' | 'daily' | 'archive';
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
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function AppNavigation() {
  return (
    <NavigationContainer>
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
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export type RootNavigationParams = NavigatorScreenParams<RootStackParamList>;
