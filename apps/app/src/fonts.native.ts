import { Changa_300Light } from '@expo-google-fonts/changa/300Light';
import { Changa_400Regular } from '@expo-google-fonts/changa/400Regular';
import { Changa_500Medium } from '@expo-google-fonts/changa/500Medium';
import { Changa_600SemiBold } from '@expo-google-fonts/changa/600SemiBold';
import { Changa_700Bold } from '@expo-google-fonts/changa/700Bold';
import { Saira_400Regular } from '@expo-google-fonts/saira/400Regular';
import { Saira_500Medium } from '@expo-google-fonts/saira/500Medium';
import { Saira_600SemiBold } from '@expo-google-fonts/saira/600SemiBold';
import { Saira_700Bold } from '@expo-google-fonts/saira/700Bold';
import * as Font from 'expo-font';

/** The keys are the family names in TEXT_FAMILIES and NUM_FAMILIES (@engaz/ui/fonts). */
export async function loadFonts(): Promise<void> {
  await Font.loadAsync({
    Changa_300Light,
    Changa_400Regular,
    Changa_500Medium,
    Changa_600SemiBold,
    Changa_700Bold,
    Saira_400Regular,
    Saira_500Medium,
    Saira_600SemiBold,
    Saira_700Bold,
  });
}
