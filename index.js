import { registerRootComponent } from 'expo';

// A raiz é o Bootstrap, não o App: ele aplica o tema salvo antes de carregar
// as telas (veja src/app/Bootstrap.tsx).
import { Bootstrap } from './src/app/Bootstrap';

registerRootComponent(Bootstrap);
