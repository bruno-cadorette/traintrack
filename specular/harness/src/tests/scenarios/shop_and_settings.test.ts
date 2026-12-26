/** A purchase, a change of rails back and forth, and the settings that are not ranked. */
import { save, scenario } from '../app';

scenario('shop_and_settings', () => ({ save: save(1, (document) => { document.hellCleared = 5; }) }), [
  async (app) => {
    await app.launch();
    await app.tap('shopTitle');
    await app.tap('shopTabRails');
    await app.tap('shopItemPrice', { name: 'Cuivre', price: 120 });
    await app.answer('shopBuy');
    await app.tap('backToMenu');
    await app.openSettings();
    await app.tap('sound');
    await app.tap('themeDark');
    await app.tap('board3d');
    await app.tap('board3d');
    await app.tap('reverseDragErases');
    await app.tap('sound');
    await app.closeSettings();
  },
]);
