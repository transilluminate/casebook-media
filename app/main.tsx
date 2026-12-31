import { render } from 'preact';
import 'casebook-core/fonts.css';
import 'casebook-core/tokens.css';
import 'casebook-core/core.css';
import './styles.css';
import { App } from './App.tsx';
import { drivable } from './drive.ts';
import { settings } from './settings.ts';

settings.apply();
render(<App />, document.getElementById('app')!);
drivable();
