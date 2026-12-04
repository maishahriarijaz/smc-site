// Shafik Math Care — Storefront & Student Dashboard Entry Module
import { installStorefrontChrome } from './ui/chrome.js';
import './features/batches.js';
import './features/storefront.js';
import './features/cloud.js';
import './features/dashboard.js';
import { initExamsFeature } from './features/exams.js';
import './features/checkout.js';
import './features/gateway.js';

initExamsFeature();
installStorefrontChrome();
