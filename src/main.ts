import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { app } from './core/app.svelte';
import { pwa } from './core/pwa.svelte';

pwa.start();
mount(App, { target: document.getElementById('app')! });
void app.start();
