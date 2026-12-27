import { useEffect, useState } from 'react';
import { Alert, AlertButton, Modal, Platform, StyleSheet, Text, View } from 'react-native';

import { useDialogStyles } from './dialogStyles';
import { ChunkyCard, GameButton } from './GameMenu';

type PendingAlert = {
  title: string;
  message?: string;
  buttons: AlertButton[];
};

let current: PendingAlert | null = null;
const listeners = new Set<(alert: PendingAlert | null) => void>();

function setCurrent(alert: PendingAlert | null) {
  current = alert;
  listeners.forEach((listener) => listener(alert));
}

/**
 * Same call as `Alert.alert`. On the web, react-native-web's `Alert.alert` does
 * nothing at all, so the alert is drawn in the app by `AlertHost` instead.
 *
 * Returns a function that takes the alert away if it is still open. The phone's
 * own alerts cannot be closed from here: their buttons must stay harmless.
 */
export function showAlert(
  ...args: [title: string, message?: string, buttons?: AlertButton[]]
): () => void {
  if (Platform.OS !== 'web') {
    Alert.alert(...args);
    return () => undefined;
  }
  const [title, message, buttons] = args;
  const alert = { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] };
  setCurrent(alert);
  return () => {
    if (current === alert) {
      setCurrent(null);
    }
  };
}

/** Renders alerts raised with `showAlert` on the web; renders nothing on native. */
export function AlertHost() {
  const dialogStyles = useDialogStyles();
  const [alert, setAlert] = useState<PendingAlert | null>(current);

  useEffect(() => {
    listeners.add(setAlert);
    return () => {
      listeners.delete(setAlert);
    };
  }, []);

  if (Platform.OS !== 'web' || !alert) {
    return null;
  }

  const cancel = alert.buttons.find((button) => button.style === 'cancel');
  const press = (button?: AlertButton) => {
    setCurrent(null);
    button?.onPress?.();
  };
  // Cancel goes last, under the action, like the other dialogs of the game.
  const ordered = [
    ...alert.buttons.filter((button) => button !== cancel),
    ...(cancel ? [cancel] : []),
  ];

  return (
    <Modal
      accessibilityViewIsModal
      animationType="fade"
      onRequestClose={() => press(cancel)}
      transparent
      visible
    >
      <View style={dialogStyles.modalBackdrop}>
        <ChunkyCard style={dialogStyles.compactDialog}>
          <View style={styles.body}>
            <Text style={dialogStyles.title}>{alert.title}</Text>
            {alert.message ? <Text style={dialogStyles.text}>{alert.message}</Text> : null}
          </View>
          {ordered.map((button, index) => (
            <GameButton
              key={`${button.text ?? ''}-${index}`}
              label={button.text ?? 'OK'}
              onPress={() => press(button)}
              variant={
                button.style === 'cancel'
                  ? 'secondary'
                  : button.style === 'destructive'
                    ? 'danger'
                    : 'primary'
              }
            />
          ))}
        </ChunkyCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 8,
    paddingBottom: 4,
  },
});
