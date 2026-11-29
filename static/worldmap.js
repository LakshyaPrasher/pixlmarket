/* ============================================================================
   PIXL MARKET — 3D COUNTRY CHOROPLETH GLOBE (static/worldmap.js)
   Pixel globe: every country is coloured by its tracked index move.
   Falls back to the legacy region mask when window.WORLD_GEO is absent.
   ============================================================================ */
(() => {
  'use strict';

  const stage = document.getElementById('wmStage');
  const canvas = document.getElementById('wmCanvas');
  const hubRoot = document.getElementById('wmHubs');
  const panel = document.getElementById('wmPanel');
  if (!stage || !canvas || !hubRoot || !panel) return;

  /* Legacy fallback mask (240 x 96, 1.5 cells, 4 bits per cell). */
  const REGION_B64 = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREREREAERERERERERERERERERAAERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREQABEREREAERERERERERERERERERERERAAAAAAAAAAAAAAAAMzMzAAAAAAAAAzAAAAAAAAAAAAAAAAAAAzMzAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAABEQEQEREBERERAAAREREREREREREREREREREREQAAAAAAAAAAAAADMzMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARAAAAAAAAAAAAAREREAAAABEREREREREREREREREREREQAAAAAAAAAAAAAAMzAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEREBEAAREAARAAAQAAAAAAAAABEREREREREREREREREQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMAAAAAAAAAAAADMzMzMzMzMAAAAAAAAAADMzAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzAAAAAAAAAAAAAzMzMzMzMzMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREQERAQEQAREBEAERERAAAAAAAAAAABERERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADMAAAAAAzAAAAMzMzMzMzMzMzMzMzMzMzMwAAAAMwAAAAAAAAAAAAAAAAMwAAAAAAAAEAAAAAAAAAAAAAABAAEREREQAAABEAERERERERAAAAAAAAARERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADMwAAAAMzAzMzMzMzMzMzMzMzMzMzMzMzMwAzMzMzMzMwAAAAAAAAAAADAAAAAAABEREREREREQAAABERABAAEREREREQEBEAAAEAABERERAAAAAAEREREREREREREQAAAAAAAAAAAAAAAAAAAzMzMzMAAAAAAAAAAAAwAAMzAzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMAAAADMzMAMwAAAAEREREREREREREREREREREREQAAEQAAEQEREAEQAAABERAAAAAAAREREREREREAAAAAAAAAAAAAAAAAAAAzMzMzMzMzMwADMAAzAzMzMzAzMDMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzAzAAAAEREREREREREREREREREREREREREREREREREQAAABEREREAAAEREREREREAAAAAAAAAAAAAAAAAAAAAMzMzMzMzMzMzAAMzMzMzMzMzMzAzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzAAMwAAEREREREREREREREREREREREREREREREREREQEAABERERABAAAAARERERAAAAAAAAMzMzAAAAAAAAAAADMzMwADMzMwAAMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzAAAAAAAAARERERERERERERERERERERERERERERERABEBEAAAEREQAAAAABERERAAAAAAAAAzAAAAAAAAAAAAMzMzMAMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMwAAAAAAAREREREREREREREREREREREREREREREREAAAAQABEQABEAAAAAAAEREQAAAAAAAAAAAAAAAAAAAAAzMzMzADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMDMzMzMAAAAAAAARERERERARERERERERERERERERERERERAAAAAAABEREQAAAAAAAAABEAAAAAAAAAAAAAAAAAAAAAMzMzMzADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMwAAAzMzAAAAAAAAAAAAEREQAAAAAAERERERERERERERERERERAAAAAAABEREQARAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzMzMzAAAzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzADADMAADMAAAAAAAAAAAAAAAAAEBAAAAAAAAAREREREREREREREREREAAAAAAAEREREREAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAADMwAAAzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzAAAAAAAAMzAAAAAAAAAAAAAAAAAQAAAAAAAAAAABEREREREREREREREREREQAAAAEREREREAAAAAAAAAAAAAAAAAAAAAAAADMAAAADMDMwADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMwAAAAAAADMzMAAAAAAAAAAAAAAQAAAAAAAAAAAAAAEREREREREREREREREREREQAREREREREREAAAAAAAAAAAAAAAAAAAAAAwMwAAAAMAADAzMzMzMzMzMzMzMzMzMzM4iDMzMzMzMzMzMzMzMzMzMzMzMzMzMzAAAAAAAAADMzAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAREREREREREREREREREREQAREREREREREQAAAAAAAAAAAAAAAAAAAAMwMzAAMzMzMzMzMzMzMzMzMzMzMzMzM4iIiIiIgzMzMzMzMzMzMzMzMzMziDMzMzMzMwAAAAADMwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABERERERERERERERERERERAREREREREREAAAAAAAAAAAAAAAAAAAAAAAMzMAMzMzMzMzMzMzMzMzMzMzMzMzOIiIiIiIiDMzMzMzMzMzMzMzMzM4iIMzMzMzMwAAAAADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREREREREREREREREREREREAEQAAAAAAAAAAAAAAAAAAAAAAADMAAzMzMzMzMzMzMzMzMzMzM4iIiIiIiIiIiIiIiDMziIM4iIODMzMzM4iIgzMzMzMDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEREREREREREREREREREREREREQEQAAERAAAAAAAAAAAAAAAAAAAAAAMDMzMzMzMzMzMzMzMzMzMzOIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIMzMzAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREREREREREREREQAAAAEAAAAAAAAAAAAAAAAAAAAAAzMzMzMzMzMzMzMzMzMzMzM4iIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiDMzAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREREREREREREREREQAAAAAAAAAAAAAAAAAAAAAAAAADMzMzMzMzMzMzMwAwAzMzMwAIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiDMwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREREREREREREQAQAAAAAAAAAAAAAAAAAAAAAAAAAAADMzMzMwAzMzMzMAAAADMzMACIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIMzMACIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREREREREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMzMwAAAzAAMzMzMAAAAABjMwAIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIMAAAiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARERERERERERERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMzMAAAAAMwAzMzYAZmYAZmZmAAiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREREREREREQAAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMzAAAAAAAwAzAAZmZmZmZmZmAAiIiIiIiIiIiIiIiIiIiIiIiIiIiIiAgIgAAAAAiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREREREREREREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMzAAAAAAAwADMAZmZmZmZmd3AAiIiIiIiHiIiIiIiIiIiIiIiIiIiIgAAIiAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAERERERERERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADMwAEBEQAAAAAAAZmZmZmZmd3d3d3eIh3d3d3iIiIiIiIiIiIiIiIiIiIAAiAAACIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAERERERERERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEQEREREQAAAAAAzAABgZmZmZ3d3d3d3d3d3d3eIiIiIiIiIiIiIiIiIiAAAiACIiIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREREREREREREQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREQAAAAAAAAAAAZmZmd3d3d3d3d3d3d3d4iIiIiIiIiIiIiIiIiAAAAACIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAERERERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREQABEAAAAAGZmZmZnd3d3d3d3d3d3eIiIiIiIiIiIiIiIiIiIAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAERERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREBERERERGZmZmZnd3d3d3d3d3d3d4iIiIiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQERERERERABAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAERERERERERERERERERERGZmZmZgB3d3d3d3d3d3d3d4iIiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARAREREREAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREREREREQAZmZmZmAHd3d3d3d3d3d3d3d3d3d4iIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEBEREREAAAAAABEBAAAAAAAAAAAAAAAAAAAAAAAAAAAERERERERERERERERERERERAZmZmZmAABnd3d3d3d3d3d3d3d3iIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAEREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAERERERERERERERERERERERABmZmZmYAZgAAAAd3d3d3d3d3d3iIiIiIiIiIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREREREREREREREREREAGZmZmZmZmAAAAB3d3d3d3d3d4iIiIiIiIiIAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREREREREREREREREREQGZmZmZmZmYAAAB3d3d3d3dwB4iIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREAAAEQAAABEQAAAAAAAAAAAAAAAAAAAAAAAABEREREREREREREREREREREREQAZmZmZmZmAAAAAAB3d3d3cAAIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEREQABEQAAAAAAEQAAAAAAAAAAAAAAAAAAAAAABEREREREREREREREREREREREQAZmZmZmZgAAAAAAB3d3dwAAAAiIiIiAiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABERERERERERERERERERERERERABmZmZmYAAAAAAAB3d3cAAAAAiIiIiAAAAAAIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAABERERERERERERERERERERERERABmZmZgAAAAAAAAB3d3AAAAAAgIiIiIAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREQAAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREREREREREREREREREREQGZmAAAAAAAAAAAHdwAAAAAAAIiIiIgAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEAAAAAAAAAAAAAAAAAAAAAAAAAAAAABERERERERERERERERERERERERERGAAAAAAAAAAAAAHdwAAAAAAAAiIiIgAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAACAgAAAAAAAAAAAAAAAAAAAAAAAERERERERERERERERERERERERERAAEQAAAAAAAAAAAdwAAAAAAAAAAiIAAAAAAgIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAiAiIiIAAAAAAAAAAAAAAAAAAAAAREREREREREREREREREREREREREREQAAAAAAAAAAAdwAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABACIiIiIiIgAAAAAAAAAAAAAAAAAAAAREREREREREREREREREREREREREREAAAAAAAAAAAAAHAAAAAAAIgAAAAAAAAACIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIiIiAAAAAAAAAAAAAAAAAAAABEREREREREREREREREREREREREREAAAAAAAAAAAAAHAAAAAAAACAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIiIiIiMAAAAAAAAAAAAAAAAAAAREREAARERERERERERERERERERAAAAAAAAAAAAAAAAAAAAACACIAAAAAIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiMgAAAAAAAAAAAAAAAAAAAAAAAAAARERERERERERERERERAAAAAAAAAAAAAAAAAAAAACICIAAAACIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIiIiIiMgAAAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREREQAAAAAAAAAAAAAAAAAAAAAAIgIAAAIiIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAAARERERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAiIAACIiIgIiACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIgAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREQAAAAAAAAAAAAAAAAAAAAAAAAACIAACIiIAAAACACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAREREREREREREREAAAAAAAAAAAAAAAAAAAAAAAAAACIgACIiICIAAAAAICIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAABEREREREREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAIiAAACAAAgAgAAIiIhVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiAAAAAAAAAAAAAAIhVUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAERERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIAIAAAAAAAAAIAIhVVQAAAFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAARERERERERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiAAAAAAAAAAIhVBVAAAABQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIiIiIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAREREREREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAFUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIiIiIiIiIiIiIgAAAAAAAAAAAAAAAAAAAAAAREREREREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIiIgAAAAAAAAAAAAAAAAAAAAAAREREREREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVVUAAFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAEREREREREREREAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUFVVUABVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAEREREREREREREAABEQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFVVVVUABVUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAEREREREREREQAAEREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVVVVVVVBVUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAEREREREREREAAAEREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVVVVVVVVVVVQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAAARERERERERAAAAARAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVVVVVVVVVVVVVAAAAAABQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAREREREREREAAAERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFVVVVVVVVVVVVVVUAAAAAAFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAABEREREREREAAAERAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVVVVVVVVVVVVVVVVQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAABERERERERAAAAEQAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVVVVVVVVVVVVVVVVVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVVVVVVVVVVVVVVVVVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAABEREREREQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVVVVVVVVVVVVVVVVVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEREREREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFVVVVVVVVVVVVVVVVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARERERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFVVVVVVVVVVVVVVVVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAREREQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFVVVVUAAFVVVVVVVVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFVVVQAAAAUFVVVVVQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFVVVVUAAAAAAAAABQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVVVVUAAAAAAAAAAFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVBQAAAAAAAAAAAFVQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVAAAAAAAAAAAFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVAAAAAAAAAAVQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiIgAAAiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACIiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIiIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

  const DEG = Math.PI / 180;
  const TAU = Math.PI * 2;
  const FB = { cols: 240, rows: 96, latTop: 84, latStep: 1.5, lonStep: 1.5, rowBytes: 120 };

  const NEUTRAL_RGB = [88, 100, 120];
  const FLAT_RGB = [35, 136, 159];
  const UP_RGB = [215, 255, 62];
  const DOWN_RGB = [255, 92, 43];
  const SLATE_RGB = [44, 52, 70];
  const LAND_DARK = [10, 15, 26];
  const BORDER_RGB = [53, 224, 255];
  const FADE_MS = 250;
  const ACID = '#d7ff3e';
  const EMBER = '#ff5c2b';
  const CYAN = '#35e0ff';

  const REGIONS = [
    { code: 1, key: 'north_america', name: 'NORTH AMERICA', hub: 'NEW YORK', lat: 40.71, lon: -74.0, tz: 'America/New_York', color: '#7b5cff' },
    { code: 2, key: 'south_america', name: 'SOUTH AMERICA', hub: 'SÃO PAULO', lat: -23.55, lon: -46.63, tz: 'America/Sao_Paulo', color: '#35e0ff' },
    { code: 3, key: 'europe', name: 'EUROPE', hub: 'LONDON', lat: 51.5, lon: -0.12, tz: 'Europe/London', color: '#35e0ff' },
    { code: 4, key: 'africa', name: 'AFRICA', hub: 'JOHANNESBURG', lat: -26.2, lon: 28.0, tz: 'Africa/Johannesburg', color: '#ff843d' },
    { code: 5, key: 'oceania', name: 'OCEANIA', hub: 'SYDNEY', lat: -33.87, lon: 151.2, tz: 'Australia/Sydney', color: '#d7ff3e' },
    { code: 6, key: 'middle_east', name: 'MIDDLE EAST', hub: 'TEL AVIV', lat: 32.08, lon: 34.78, tz: 'Asia/Jerusalem', color: '#ffd447' },
    { code: 7, key: 'south_asia', name: 'SOUTH ASIA', hub: 'MUMBAI', lat: 19.07, lon: 72.87, tz: 'Asia/Kolkata', color: '#ff843d' },
    { code: 8, key: 'east_asia', name: 'EAST ASIA', hub: 'TOKYO', lat: 35.68, lon: 139.69, tz: 'Asia/Tokyo', color: '#d7ff3e' },
  ];

  const CITIES = [
    { name: 'NEW YORK', lat: 40.71, lon: -74.0, hub: true },
    { name: 'TORONTO', lat: 43.65, lon: -79.38 },
    { name: 'CHICAGO', lat: 41.88, lon: -87.63 },
    { name: 'MEXICO CITY', lat: 19.43, lon: -99.13 },
    { name: 'SÃO PAULO', lat: -23.55, lon: -46.63, hub: true },
    { name: 'LONDON', lat: 51.5, lon: -0.12, hub: true },
    { name: 'FRANKFURT', lat: 50.11, lon: 8.68 },
    { name: 'PARIS', lat: 48.86, lon: 2.35 },
    { name: 'ZURICH', lat: 47.37, lon: 8.54 },
    { name: 'MADRID', lat: 40.42, lon: -3.7 },
    { name: 'JOHANNESBURG', lat: -26.2, lon: 28.0, hub: true },
    { name: 'TEL AVIV', lat: 32.08, lon: 34.78, hub: true },
    { name: 'DUBAI', lat: 25.2, lon: 55.27 },
    { name: 'MUMBAI', lat: 19.07, lon: 72.87, hub: true },
    { name: 'TOKYO', lat: 35.68, lon: 139.69, hub: true },
    { name: 'HONG KONG', lat: 22.32, lon: 114.17 },
    { name: 'SHANGHAI', lat: 31.23, lon: 121.47 },
    { name: 'SEOUL', lat: 37.57, lon: 126.98 },
    { name: 'SYDNEY', lat: -33.87, lon: 151.2, hub: true },
  ];

  const MARKETS = [
    { id: 'SP500', city: 'NEW YORK', venue: 'NYSE · NASDAQ', lat: 40.71, lon: -74.0, tz: 'America/New_York' },
    { id: 'BVSP', city: 'SÃO PAULO', venue: 'B3 BOVESPA', lat: -23.55, lon: -46.63, tz: 'America/Sao_Paulo' },
    { id: 'FTSE', city: 'LONDON', venue: 'LSE', lat: 51.5, lon: -0.12, tz: 'Europe/London' },
    { id: 'JSE', city: 'JOHANNESBURG', venue: 'JSE', lat: -26.2, lon: 28.0, tz: 'Africa/Johannesburg' },
    { id: 'ASX', city: 'SYDNEY', venue: 'ASX', lat: -33.87, lon: 151.2, tz: 'Australia/Sydney' },
    { id: 'TA125', city: 'TEL AVIV', venue: 'TASE', lat: 32.08, lon: 34.78, tz: 'Asia/Jerusalem' },
    { id: 'NIFTY50', city: 'MUMBAI', venue: 'NSE · BSE', lat: 19.07, lon: 72.87, tz: 'Asia/Kolkata' },
    { id: 'NIKKEI', city: 'TOKYO', venue: 'TSE', lat: 35.68, lon: 139.69, tz: 'Asia/Tokyo' },
  ];

  const marketById = new Map(MARKETS.map((m) => [m.id, m]));

  function unit(lat, lon) {
    const la = lat * DEG;
    const lo = lon * DEG;
    const cos = Math.cos(la);
    return { x: cos * Math.sin(lo), y: Math.sin(la), z: cos * Math.cos(lo) };
  }

  CITIES.forEach((city) => { city.vec = unit(city.lat, city.lon); });
  MARKETS.forEach((market) => { market.vec = unit(market.lat, market.lon); });

  function decodeB64(b64) {
    try {
      const raw = atob(b64);
      const out = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
      return out;
    } catch {
      return new Uint8Array(0);
    }
  }

  let fallbackMask = null;
  function regionCodeAt(c, r) {
    if (c < 0 || c >= FB.cols || r < 0 || r >= FB.rows || !fallbackMask || !fallbackMask.length) return 0;
    const byte = fallbackMask[r * FB.rowBytes + (c >> 1)];
    return (c & 1) ? (byte & 0x0F) : (byte >> 4);
  }

  function compileAtlas(src) {
    const { cols, rows, latTop, latStep, lonStep, codeAt } = src;
    const metaByCode = new Map();
    const groups = new Map();
    const groupOf = new Map();
    const regionGroups = new Map();
    const mask = src.mask instanceof Uint8Array ? src.mask : new Uint8Array(cols * rows);
    const borderFlag = new Uint8Array(cols * rows);
    let codeMax = 0;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const code = codeAt(c, r);
        if (!code) continue;
        const mi = r * cols + c;
        mask[mi] = code;
        if (code > codeMax) codeMax = code;

        let meta = metaByCode.get(code);
        if (!meta) {
          const raw = src.countries[code] || null;
          meta = raw ? {
            code,
            name: String(raw.name || '').toUpperCase() || `LAND ${code}`,
            iso: raw.iso ? String(raw.iso).toUpperCase() : '',
            indexId: raw.indexId || null,
            region: raw.region || null,
          } : {
            code,
            name: `LAND ${code}`,
            iso: '',
            indexId: null,
            region: null,
          };
          metaByCode.set(code, meta);
        }

        let group = groupOf.get(code);
        if (!group) {
          const key = src.kind === 'regions' ? `r${code}` : (meta.indexId || '#none');
          group = groups.get(key);
          if (!group) {
            group = {
              key,
              indexId: meta.indexId,
              regionCode: src.kind === 'regions' ? code : null,
              rgb: [88, 100, 120],
              from: null,
              target: null,
            };
            groups.set(key, group);
          }
          groupOf.set(code, group);
          if (src.kind === 'regions') regionGroups.set(code, group);
        }

        const nDown = r < rows - 1 ? codeAt(c, r + 1) : 0;
        const nRight = c < cols - 1 ? codeAt(c + 1, r) : 0;
        if ((nDown && nDown !== code) || (nRight && nRight !== code)) {
          borderFlag[mi] = 1;
        }
      }
    }

    return {
      kind: src.kind,
      cols,
      rows,
      latTop,
      latStep,
      lonStep,
      codeAt,
      mask,
      borderFlag,
      codeMax,
      metaByCode,
      groupList: Array.from(groups.values()),
      groupOf,
      regionGroups,
    };
  }

  function buildAtlas() {
    const geo = window.WORLD_GEO;
    if (geo
      && typeof geo.maskB64 === 'string'
      && Number(geo.cols) > 0
      && Number(geo.rows) > 0
      && Number.isFinite(Number(geo.latTop))
      && Number.isFinite(Number(geo.latStep))
      && Number.isFinite(Number(geo.lonStep))) {
      try {
        const mask = decodeB64(geo.maskB64);
        const cols = Number(geo.cols);
        const rows = Number(geo.rows);
        if (mask.length >= cols * rows) {
          return compileAtlas({
            kind: 'countries',
            cols,
            rows,
            latTop: Number(geo.latTop),
            latStep: Number(geo.latStep),
            lonStep: Number(geo.lonStep),
            mask,
            countries: Array.isArray(geo.countries) ? geo.countries : [],
            codeAt: (c, r) => ((c >= 0 && c < cols && r >= 0 && r < rows) ? mask[r * cols + c] : 0),
          });
        }
      } catch {
        /* fall through to the region atlas */
      }
    }

    if (!fallbackMask) fallbackMask = decodeB64(REGION_B64);
    return compileAtlas({
      kind: 'regions',
      cols: FB.cols,
      rows: FB.rows,
      latTop: FB.latTop,
      latStep: FB.latStep,
      lonStep: FB.lonStep,
      countries: [null, ...REGIONS.map((region) => ({
        name: region.name,
        iso: '',
        indexId: null,
        region: region.key,
      }))],
      codeAt: regionCodeAt,
    });
  }

  const atlas = buildAtlas();

  const el = {
    kicker: document.getElementById('wmKicker'),
    title: document.getElementById('wmTitle'),
    state: document.getElementById('wmState'),
    time: document.getElementById('wmTime'),
    meta: document.getElementById('wmMeta'),
    movers: document.getElementById('wmMovers'),
    open: document.getElementById('wmOpen'),
    hint: document.getElementById('wmHint'),
    headline: document.getElementById('wmHeadline'),
    statusAll: document.getElementById('wmStatusAll'),
    legendNote: document.getElementById('wmLegendNote'),
    utc: document.getElementById('wmUtc'),
    tl: document.querySelector('.wm-hud .wm-tl'),
  };

  const view = {
    cw: 0, ch: 0, dpr: 1, ctx: canvas.getContext('2d'),
    raf: 0, last: 0, visible: true, summary: null,
    yaw: -0.72, tilt: 0.22, zoom: 1, yawVel: 0, reset: null,
    dragging: false, moved: 0, lastX: 0, lastY: 0,
    stageHover: false, resumeAt: 0,
    hoverCode: 0, hoverColor: 0, hoverId: null, focusId: null, previewId: null,
    geoFrame: null, stars: [], leader: null,
    sig: '', liveSig: '', indexById: new Map(),
  };

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* --- tooltip ------------------------------------------------------------ */
  const tip = document.createElement('div');
  tip.className = 'wm-tip';
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');
  tip.innerHTML = '<div class="wm-tip-head"><b class="wm-tip-name"></b><i class="wm-tip-state"></i></div>'
    + '<div class="wm-tip-idx"></div>'
    + '<div class="wm-tip-foot"><span class="wm-tip-price"></span><span class="wm-tip-chg"></span></div>'
    + '<div class="wm-tip-tag"></div>';
  stage.appendChild(tip);

  const tipName = tip.querySelector('.wm-tip-name');
  const tipIdx = tip.querySelector('.wm-tip-idx');
  const tipPrice = tip.querySelector('.wm-tip-price');
  const tipChg = tip.querySelector('.wm-tip-chg');
  const tipState = tip.querySelector('.wm-tip-state');
  const tipTag = tip.querySelector('.wm-tip-tag');
  let tipMode = null;

  function fitTip(name, idx, price, pct, state, tag) {
    tipName.textContent = name;
    tipIdx.textContent = idx;
    tipPrice.textContent = price;
    const hasPct = typeof pct === 'number' && Number.isFinite(pct);
    if (hasPct) {
      const up = pct >= 0;
      tipChg.textContent = `${up ? '▲' : '▼'} ${Math.abs(pct).toFixed(2)}%`;
      tipChg.className = `wm-tip-chg ${up ? 'up' : 'down'}`;
    } else {
      tipChg.textContent = '—';
      tipChg.className = 'wm-tip-chg flat';
    }
    tipState.textContent = state || '—';
    tipState.className = `wm-tip-state${state === 'LIVE' ? ' is-live' : ''}`;
    tipTag.textContent = tag || '';
  }

  function placeTip(x, y, above) {
    tip.hidden = false;
    const rect = stage.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let left = above ? x - tw / 2 : x + 16;
    let top = above ? y - th - 18 : y + 16;
    if (!above && left + tw > rect.width - 8) left = x - tw - 16;
    if (above && top < 8) top = y + 22;
    left = Math.max(8, Math.min(left, Math.max(8, rect.width - tw - 8)));
    top = Math.max(8, Math.min(top, Math.max(8, rect.height - th - 8)));
    tip.style.transform = `translate3d(${Math.round(left)}px,${Math.round(top)}px,0)`;
  }

  function hideTip() {
    tip.hidden = true;
    tipMode = null;
  }

  function renderTip() {
    if (!tipMode || !view.visible) {
      tip.hidden = true;
      return;
    }
    if (tipMode.kind === 'hub') {
      const market = marketById.get(tipMode.id);
      if (!market) { hideTip(); return; }
      const q = view.indexById.get(tipMode.id);
      const pct = q ? Number(q.changePct) : null;
      fitTip(
        market.city,
        q ? q.name : market.id,
        q ? fmtPrice(q) : '—',
        Number.isFinite(pct) ? pct : null,
        q ? q.state : '—',
        market.venue,
      );
      placeTip(tipMode.x, tipMode.y, true);
      return;
    }

    const meta = atlas.metaByCode.get(tipMode.code);
    if (!meta) { hideTip(); return; }
    if (atlas.kind === 'regions') {
      const region = REGIONS.find((r) => r.key === meta.region);
      const qs = region ? region.indices : [];
      fitTip(
        meta.name,
        qs.length ? `${qs.length} INDEX${qs.length === 1 ? '' : 'ES'}` : 'NO TRACKED INDEX',
        qs.length ? `${qs.length} idx` : '—',
        region && qs.length ? region.avg : null,
        region && region.live ? 'LIVE' : (qs.length ? 'CLOSED' : '—'),
        'REGION',
      );
      placeTip(tipMode.x, tipMode.y, false);
      return;
    }

    const q = meta.indexId ? view.indexById.get(meta.indexId) : null;
    const pct = q ? Number(q.changePct) : null;
    fitTip(
      meta.name,
      meta.indexId ? (q ? q.name : meta.indexId) : 'NO TRACKED INDEX',
      q ? fmtPrice(q) : '—',
      Number.isFinite(pct) ? pct : null,
      meta.indexId ? (q ? q.state : '—') : 'UNTRACKED',
      meta.iso || 'COUNTRY',
    );
    placeTip(tipMode.x, tipMode.y, false);
  }

  /* --- market hubs -------------------------------------------------------- */
  const hubEls = new Map();
  MARKETS.forEach((market) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wm-hub';
    btn.dataset.id = market.id;
    btn.style.setProperty('--c', CYAN);
    btn.innerHTML = `<i class="wm-dot" aria-hidden="true"></i><span class="wm-label"><b>${market.city}</b><em data-chg>—</em><span class="sr-only" data-a11y></span></span>`;
    hubRoot.appendChild(btn);
    hubEls.set(market.id, btn);

    btn.addEventListener('pointerenter', () => {
      if (!canHover) return;
      view.hoverId = market.id;
      tipMode = null;
      previewMarket(market.id);
      showHubTip(market.id);
    });
    btn.addEventListener('pointerleave', () => {
      if (view.hoverId === market.id) view.hoverId = null;
      if (tipMode && tipMode.kind === 'hub' && tipMode.id === market.id) hideTip();
      scheduleReset();
    });
    btn.addEventListener('focus', () => {
      view.focusId = market.id;
      previewMarket(market.id);
      showHubTip(market.id);
    });
    btn.addEventListener('blur', () => {
      if (view.focusId === market.id) view.focusId = null;
      if (tipMode && tipMode.kind === 'hub' && tipMode.id === market.id) hideTip();
      scheduleReset();
    });
    btn.addEventListener('click', () => {
      window.PIXL?.selectAsset?.(market.id, true);
    });
  });

  function showHubTip(id) {
    const btn = hubEls.get(id);
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    if (!r.width && !r.height) return;
    tipMode = {
      kind: 'hub',
      id,
      x: r.left - s.left + r.width / 2,
      y: r.top - s.top + r.height / 2,
    };
    renderTip();
  }

  /* --- formatting --------------------------------------------------------- */
  const timeFmt = new Map();
  function localHM(tz) {
    try {
      if (!timeFmt.has(tz)) {
        timeFmt.set(tz, new Intl.DateTimeFormat('en-GB', {
          timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false,
        }));
      }
      return timeFmt.get(tz).format(new Date());
    } catch {
      return '--:--';
    }
  }

  const CURRENCY = {
    USD: '$', INR: '₹', GBP: '£', EUR: '€', JPY: '¥', CNY: '¥', HKD: 'HK$',
    AUD: 'A$', CAD: 'C$', CHF: 'CHF ', BRL: 'R$', ZAR: 'R', ILS: '₪', KRW: '₩',
  };

  function fmtPct(v) {
    const n = Number(v) || 0;
    return `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}%`;
  }

  function fmtPrice(q) {
    const n = Number(q && q.price);
    if (!Number.isFinite(n)) return '—';
    const dp = Number.isInteger(q.dp) ? q.dp : 2;
    const s = n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
    return `${CURRENCY[q.currency] || ''}${s}`;
  }

  function quoteList() {
    try {
      return window.PIXL?.getQuotes?.() || [];
    } catch {
      return [];
    }
  }

  function moversFor(quotes, count) {
    return quotes
      .slice()
      .sort((a, b) => Math.abs(Number(b.changePct) || 0) - Math.abs(Number(a.changePct) || 0))
      .slice(0, count);
  }

  function overDark(rgb, alpha) {
    const k = 1 - alpha;
    return [
      Math.round(rgb[0] * alpha + LAND_DARK[0] * k),
      Math.round(rgb[1] * alpha + LAND_DARK[1] * k),
      Math.round(rgb[2] * alpha + LAND_DARK[2] * k),
    ];
  }

  function countryRGB(q) {
    if (!q) return NEUTRAL_RGB.slice();
    const pct = Number(q.changePct) || 0;
    const abs = Math.abs(pct);
    if (abs < 0.15) return FLAT_RGB.slice();
    const t = Math.min(1, (abs - 0.15) / 2.2);
    const target = pct > 0 ? UP_RGB : DOWN_RGB;
    const mix = 0.25 + 0.75 * t;
    return overDark([
      SLATE_RGB[0] + (target[0] - SLATE_RGB[0]) * mix,
      SLATE_RGB[1] + (target[1] - SLATE_RGB[1]) * mix,
      SLATE_RGB[2] + (target[2] - SLATE_RGB[2]) * mix,
    ], 0.50 + 0.44 * t);
  }

  function heatRGB(avg, count) {
    if (!count) return NEUTRAL_RGB.slice();
    const abs = Math.abs(avg);
    if (abs < 0.15) return FLAT_RGB.slice();
    const mag = Math.min(1, (abs - 0.15) / 2.2);
    const t = 0.30 + 0.70 * mag;
    const base = [38, 46, 62];
    const target = avg >= 0 ? UP_RGB : DOWN_RGB;
    return overDark([
      base[0] + (target[0] - base[0]) * t,
      base[1] + (target[1] - base[1]) * t,
      base[2] + (target[2] - base[2]) * t,
    ], 0.92);
  }

  function hoverRGB(code) {
    const group = atlas.groupOf.get(code);
    const base = group ? group.rgb : NEUTRAL_RGB;
    return [
      Math.round(base[0] + (255 - base[0]) * 0.42),
      Math.round(base[1] + (255 - base[1]) * 0.42),
      Math.round(base[2] + (255 - base[2]) * 0.42),
    ];
  }

  /* --- screen-space pixel surface ----------------------------------------- */
  const BUF = 300;
  const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

  function packRGB(rgb) {
    const r = (rgb[0] < 0 ? 0 : rgb[0] > 255 ? 255 : rgb[0]) | 0;
    const g = (rgb[1] < 0 ? 0 : rgb[1] > 255 ? 255 : rgb[1]) | 0;
    const b = (rgb[2] < 0 ? 0 : rgb[2] > 255 ? 255 : rgb[2]) | 0;
    return LE
      ? (((255 << 24) | (b << 16) | (g << 8) | r) >>> 0)
      : (((r << 24) | (g << 16) | (b << 8) | 255) >>> 0);
  }

  const colorTable = new Uint32Array((atlas.codeMax + 1) * 2);
  const BORDER_PX = packRGB(BORDER_RGB);

  function syncColorTable() {
    for (const [code, group] of atlas.groupOf) {
      colorTable[code << 1] = packRGB(group.rgb);
      colorTable[(code << 1) | 1] = BORDER_PX;
    }
  }
  syncColorTable();

  let fadeStart = 0;
  function stepFade(now) {
    if (!fadeStart || now == null) return;
    const t = Math.min(1, (now - fadeStart) / FADE_MS);
    const e = t * t * (3 - 2 * t);
    for (const group of atlas.groupList) {
      const a = group.from;
      const b = group.target;
      if (!a || !b) continue;
      const cur = group.rgb;
      cur[0] = a[0] + (b[0] - a[0]) * e;
      cur[1] = a[1] + (b[1] - a[1]) * e;
      cur[2] = a[2] + (b[2] - a[2]) * e;
    }
    if (t >= 1) {
      for (const group of atlas.groupList) {
        if (!group.target) continue;
        group.rgb[0] = group.target[0];
        group.rgb[1] = group.target[1];
        group.rgb[2] = group.target[2];
      }
      fadeStart = 0;
    }
    syncColorTable();
  }

  const off = document.createElement('canvas');
  off.width = BUF;
  off.height = BUF;
  const offCtx = off.getContext('2d');
  const bufImage = offCtx ? offCtx.createImageData(BUF, BUF) : null;
  const bufPixels = bufImage ? new Uint32Array(bufImage.data.buffer) : new Uint32Array(0);

  const bufGeom = (() => {
    const half = BUF / 2;
    const n = BUF * BUF;
    const nx = new Float32Array(n);
    const ny = new Float32Array(n);
    const z = new Float32Array(n);
    const ok = new Uint8Array(n);
    for (let py = 0; py < BUF; py += 1) {
      const vy = (half - py - 0.5) / half;
      for (let px = 0; px < BUF; px += 1) {
        const vx = (px + 0.5 - half) / half;
        const i = py * BUF + px;
        const rr = vx * vx + vy * vy;
        nx[i] = vx;
        ny[i] = vy;
        if (rr <= 1) {
          ok[i] = 1;
          z[i] = Math.sqrt(1 - rr);
        }
      }
    }
    return { nx, ny, z, ok };
  })();

  function paintSurface(cosYaw, sinYaw, cosT, sinT) {
    if (!offCtx || !bufPixels.length) return;
    const { nx: NX, ny: NY, z: Z, ok: OK } = bufGeom;
    const mask = atlas.mask;
    const flags = atlas.borderFlag;
    const cols = atlas.cols;
    const rows = atlas.rows;
    const latTop = atlas.latTop;
    const invLon = 1 / atlas.lonStep;
    const invLat = 1 / atlas.latStep;
    const table = colorTable;
    const hover = view.hoverCode;
    const hoverPx = view.hoverColor;
    const out = bufPixels;
    for (let i = 0; i < out.length; i += 1) {
      if (!OK[i]) { out[i] = 0; continue; }
      const vx = NX[i];
      const vy = NY[i];
      const vz = Z[i];
      const y = vy * cosT + vz * sinT;
      const z = -vy * sinT + vz * cosT;
      const x0 = vx * cosYaw + z * sinYaw;
      const z0 = -vx * sinYaw + z * cosYaw;
      const lat = Math.asin(y > 1 ? 1 : y < -1 ? -1 : y) / DEG;
      const lon = Math.atan2(x0, z0) / DEG;
      const rf = (latTop - lat) * invLat;
      if (rf < 0 || rf >= rows) { out[i] = 0; continue; }
      const r = rf | 0;
      let c = ((lon + 180) * invLon) | 0;
      if (c >= cols) c = 0;
      else if (c < 0) c = cols - 1;
      const mi = r * cols + c;
      const code = mask[mi];
      if (!code) { out[i] = 0; continue; }
      const bf = flags[mi];
      out[i] = (hover && code === hover && !bf) ? hoverPx : table[(code << 1) | bf];
    }
    offCtx.putImageData(bufImage, 0, 0);
  }

  /* --- panel -------------------------------------------------------------- */
  const liveEl = document.createElement('div');
  liveEl.className = 'wm-live';
  liveEl.id = 'wmLive';
  liveEl.hidden = true;
  liveEl.innerHTML = '<div class="wm-live-head"><span class="wm-live-tag"><i aria-hidden="true"></i>24/7</span><span class="wm-live-title">CRYPTO TAPE</span></div><div class="wm-live-rows" id="wmLiveRows"></div>';
  if (el.hint && el.hint.parentNode === panel) panel.insertBefore(liveEl, el.hint);
  else panel.appendChild(liveEl);
  const liveRows = liveEl.querySelector('.wm-live-rows');

  liveRows.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-id]');
    if (btn) window.PIXL?.selectAsset?.(btn.dataset.id, true);
  });

  panel.setAttribute('aria-label', 'Global market details');

  function renderCrypto(crypto) {
    const picks = ['BTC', 'ETH', 'SOL']
      .map((key) => crypto.find((q) => q.id === key || String(q.symbol || '').startsWith(`${key}-`)))
      .filter(Boolean);
    const rows = picks.length ? picks : crypto.slice(0, 3);
    if (!rows.length) {
      liveEl.hidden = true;
      view.liveSig = '';
      return;
    }
    liveEl.hidden = false;
    const sig = rows.map((q) => `${q.id}:${q.price}:${q.changePct}:${q.state}`).join('|');
    if (sig === view.liveSig) return;
    view.liveSig = sig;
    liveRows.innerHTML = rows.map((q) => {
      const pct = Number(q.changePct) || 0;
      const up = pct >= 0;
      const cls = Math.abs(pct) < 0.005 ? '' : (up ? 'up' : 'down');
      return `<button class="wm-live-row" type="button" data-id="${q.id}">
        <span class="wm-live-name">${q.id}</span>
        <span class="wm-live-price">${fmtPrice(q)}</span>
        <span class="wm-live-chg ${cls}">${up ? '▲' : '▼'} ${Math.abs(pct).toFixed(2)}%</span>
      </button>`;
    }).join('');
  }

  function renderPanel(previewId) {
    if (!el.kicker || !view.summary) return;
    const summary = view.summary;
    const preview = previewId ? view.indexById.get(previewId) : null;
    const market = preview ? marketById.get(previewId) : null;
    const quotes = preview ? [preview] : summary.indices;
    const movers = preview ? quotes : moversFor(quotes, 3);
    const leader = preview || movers[0] || null;
    view.leader = leader;
    view.previewId = preview ? previewId : null;

    const isOpen = preview ? preview.state === 'LIVE' : summary.liveCount > 0;
    const sig = [
      preview ? preview.id : 'global',
      preview ? preview.state : `${summary.adv}:${summary.dec}`,
      preview ? summary.liveCount : summary.total,
      movers.map((m) => `${m.id}:${m.price}:${m.changePct}`).join('|'),
    ].join('~');

    el.kicker.textContent = preview ? `MARKET // ${market ? market.city : 'INDEX'}` : 'GLOBAL TAPE';
    el.title.textContent = preview ? preview.name : 'Country indices';
    el.state.textContent = preview
      ? (preview.state || 'CLOSED')
      : `${summary.adv} ADV / ${summary.dec} DEC`;
    el.state.className = `wm-state${isOpen ? ' is-open' : ''}`;
    el.time.textContent = preview
      ? `${localHM(market ? market.tz : 'UTC')} local`
      : `${summary.liveCount}/${summary.total} LIVE`;
    el.meta.textContent = preview
      ? `${fmtPrice(preview)} · ${fmtPct(preview.changePct)} · ${market ? market.venue : (preview.state || 'CLOSED')}`
      : `${summary.total} indices · ${fmtPct(summary.avg)} avg · ${summary.liveCount ? `${summary.liveCount} live` : 'all closed'}${(summary.indices || []).some((q) => q.sim) ? ' · SIM tape' : ''}`;

    if (sig !== view.sig && el.movers) {
      view.sig = sig;
      el.movers.innerHTML = movers.length
        ? movers.map((q) => {
            const pct = Number(q.changePct) || 0;
            const up = pct >= 0;
            return `<button class="wm-mover" type="button" data-id="${q.id}">
              <span class="wm-m-name">${q.name}</span>
              <span class="wm-m-price">${fmtPrice(q)}</span>
              <span class="wm-m-chg ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(pct).toFixed(2)}%</span>
            </button>`;
          }).join('')
        : '<p class="wm-empty">Waiting for index quotes…</p>';
    }

    if (el.open) {
      el.open.hidden = !leader;
      if (leader) el.open.textContent = `CHART ${leader.name} ↗`;
    }
  }

  let resetTimer = 0;
  function previewMarket(id) {
    clearTimeout(resetTimer);
    if (!view.indexById.get(id)) return;
    renderPanel(id);
  }
  function scheduleReset() {
    clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      if (!view.hoverId && !view.focusId) renderPanel(null);
    }, 260);
  }

  el.movers?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-id]');
    if (btn) window.PIXL?.selectAsset?.(btn.dataset.id, true);
  });

  el.open?.addEventListener('click', () => {
    if (view.leader) window.PIXL?.selectAsset?.(view.leader.id, true);
  });

  panel.addEventListener('pointerenter', () => {
    clearTimeout(resetTimer);
    hideTip();
  });
  panel.addEventListener('pointerleave', scheduleReset);

  /* --- refresh ------------------------------------------------------------ */
  function refresh() {
    const all = quoteList();
    const indices = all.filter((q) => q
      && q.sub === 'index'
      && q.region
      && q.region !== 'global'
      && Number.isFinite(Number(q.price)));
    const crypto = all.filter((q) => q
      && Number.isFinite(Number(q.price))
      && (q.cat === 'crypto' || q.sub === 'crypto'));

    const byId = new Map();
    indices.forEach((q) => byId.set(q.id, q));
    view.indexById = byId;

    let sum = 0;
    let n = 0;
    let adv = 0;
    let dec = 0;
    let liveCount = 0;

    indices.forEach((q) => {
      const pct = Number(q.changePct);
      if (Number.isFinite(pct)) {
        sum += pct;
        n += 1;
        if (pct > 0.005) adv += 1;
        else if (pct < -0.005) dec += 1;
      }
      if (q.state === 'LIVE') liveCount += 1;
    });

    REGIONS.forEach((region) => {
      const qs = indices.filter((q) => q.region === region.key);
      let rSum = 0;
      let rN = 0;
      let up = 0;
      let down = 0;
      let live = 0;
      let pre = 0;
      let post = 0;
      qs.forEach((q) => {
        const pct = Number(q.changePct);
        if (Number.isFinite(pct)) {
          rSum += pct;
          rN += 1;
          if (pct > 0.005) up += 1;
          else if (pct < -0.005) down += 1;
        }
        if (q.state === 'LIVE') live += 1;
        else if (q.state === 'PRE') pre += 1;
        else if (q.state === 'POST') post += 1;
      });
      region.indices = qs;
      region.avg = rN ? rSum / rN : 0;
      region.up = up;
      region.down = down;
      region.live = live;
      region.status = live ? 'OPEN' : pre ? 'PRE-MARKET' : post ? 'AFTER HOURS' : qs.length ? 'CLOSED' : '—';
    });

    let openRegions = 0;
    REGIONS.forEach((region) => { if (region.live > 0) openRegions += 1; });

    let fading = false;
    const wantColor = (group, rgb) => {
      const cur = group.rgb;
      if (cur[0] === rgb[0] && cur[1] === rgb[1] && cur[2] === rgb[2]) return;
      group.from = [cur[0], cur[1], cur[2]];
      group.target = rgb;
      fading = true;
    };

    if (atlas.kind === 'regions') {
      REGIONS.forEach((region) => {
        const group = atlas.regionGroups.get(region.code);
        if (group) wantColor(group, region.indices.length ? heatRGB(region.avg, region.indices.length) : NEUTRAL_RGB.slice());
      });
    } else {
      for (const group of atlas.groupList) {
        wantColor(group, group.indexId ? countryRGB(byId.get(group.indexId)) : NEUTRAL_RGB.slice());
      }
    }
    if (fading && !reduced.matches) {
      fadeStart = performance.now();
    } else if (fading) {
      for (const group of atlas.groupList) {
        if (!group.target) continue;
        group.rgb[0] = group.target[0];
        group.rgb[1] = group.target[1];
        group.rgb[2] = group.target[2];
      }
      fadeStart = 0;
    }
    syncColorTable();
    if (view.hoverCode) view.hoverColor = packRGB(hoverRGB(view.hoverCode));

    let trackedCountries = 0;
    let liveCountries = 0;
    if (atlas.kind === 'countries') {
      for (const meta of atlas.metaByCode.values()) {
        if (!meta.indexId) continue;
        trackedCountries += 1;
        const q = byId.get(meta.indexId);
        if (q && q.state === 'LIVE') liveCountries += 1;
      }
    } else {
      REGIONS.forEach((region) => {
        trackedCountries += 1;
        if (region.live > 0) liveCountries += 1;
      });
    }
    if (!trackedCountries) {
      trackedCountries = new Set(indices.map((q) => q.region)).size;
      liveCountries = new Set(indices.filter((q) => q.state === 'LIVE').map((q) => q.region)).size;
    }

    view.summary = {
      adv,
      dec,
      avg: n ? sum / n : 0,
      total: indices.length,
      liveCount,
      openRegions,
      trackedCountries,
      liveCountries,
      indices,
      crypto,
    };

    MARKETS.forEach((market) => {
      const btn = hubEls.get(market.id);
      if (!btn) return;
      const q = byId.get(market.id);
      const pct = q ? (Number(q.changePct) || 0) : null;
      const chg = btn.querySelector('[data-chg]');
      if (chg) {
        chg.textContent = q ? `${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(2)}%` : '—';
        chg.className = q ? (pct > 0.005 ? 'up' : pct < -0.005 ? 'down' : '') : '';
      }
      btn.classList.toggle('is-open', Boolean(q) && q.state === 'LIVE');
      btn.style.setProperty('--c', !q ? 'rgba(244,241,234,0.35)' : pct > 0.005 ? ACID : pct < -0.005 ? EMBER : CYAN);
      const label = q
        ? `${market.city}, ${q.name}, ${q.state}, ${pct >= 0 ? 'up' : 'down'} ${Math.abs(pct).toFixed(2)} percent, last ${fmtPrice(q)}. Activate to chart.`
        : `${market.city}, ${market.id}, quote unavailable. Activate to chart.`;
      const a11y = btn.querySelector('[data-a11y]');
      if (a11y) a11y.textContent = label;
    });

    const simulated = indices.some((q) => q && q.sim === true);

    if (el.headline) {
      const suffix = simulated
        ? ' · simulated tape · real sessions closed'
        : (liveCount === 0 ? ' · all indices closed · showing last close' : '');
      el.headline.textContent = `${adv} of ${indices.length} indices up · ${fmtPct(view.summary.avg)} average move${suffix}`;
    }
    if (el.statusAll) {
      el.statusAll.textContent = simulated
        ? 'SIMULATED TAPE · SESSIONS CLOSED'
        : liveCountries
          ? `${liveCountries}/${trackedCountries} COUNTRIES LIVE`
          : 'ALL INDICES CLOSED';
    }
    if (el.legendNote) el.legendNote.textContent = simulated ? 'SIMULATED TAPE' : (liveCount ? 'LIVE INDEX MOVE' : 'LAST CLOSE MOVE');
    if (el.tl) el.tl.textContent = 'GLOBE // COUNTRY CHOROPLETH';

    renderCrypto(crypto);
    renderPanel(view.previewId);
    if (tipMode) renderTip();

    if (view.visible && (reduced.matches || !view.raf)) draw(performance.now());
  }

  /* --- geometry / arcs ---------------------------------------------------- */
  const graticule = [];
  for (let lon = -180; lon < 180; lon += 30) {
    const pts = [];
    for (let lat = -80; lat <= 80; lat += 4) pts.push(unit(lat, lon));
    graticule.push(pts);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const pts = [];
    for (let lon = -180; lon <= 180; lon += 4) pts.push(unit(lat, lon));
    graticule.push(pts);
  }
  const equator = Array.from({ length: 91 }, (_, i) => unit(0, -180 + i * 4));

  function slerp(a, b, t) {
    const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
    const omega = Math.acos(dot);
    const sin = Math.sin(omega) || 1;
    const w1 = Math.sin((1 - t) * omega) / sin;
    const w2 = Math.sin(t * omega) / sin;
    return { x: a.x * w1 + b.x * w2, y: a.y * w1 + b.y * w2, z: a.z * w1 + b.z * w2 };
  }

  const ARC_PAIRS = [[0, 2], [2, 6], [6, 7], [7, 4], [4, 3], [3, 1], [1, 0], [2, 5], [5, 6], [5, 3]];
  const arcs = ARC_PAIRS.map(([ia, ib]) => {
    const a = MARKETS[ia].vec;
    const b = MARKETS[ib].vec;
    return Array.from({ length: 36 }, (_, i) => slerp(a, b, i / 35));
  });

  /* --- inverse picking ---------------------------------------------------- */
  function pickCountry(sx, sy) {
    const gf = view.geoFrame;
    if (!gf) return null;
    const nx = (sx - gf.cx) / gf.R;
    const ny = (gf.cy - sy) / gf.R;
    const rr = nx * nx + ny * ny;
    if (rr > 1) return null;
    const z2 = Math.sqrt(Math.max(0, 1 - rr));
    const y = ny * gf.cosT + z2 * gf.sinT;
    const z = -ny * gf.sinT + z2 * gf.cosT;
    const x0 = nx * gf.cosYaw + z * gf.sinYaw;
    const z0 = -nx * gf.sinYaw + z * gf.cosYaw;
    const lat = Math.asin(Math.max(-1, Math.min(1, y))) / DEG;
    const lon = Math.atan2(x0, z0) / DEG;

    let c = Math.floor((lon + 180) / atlas.lonStep);
    let r = Math.floor((atlas.latTop - lat) / atlas.latStep);
    if (c >= atlas.cols) c = 0;
    if (c < 0) c = atlas.cols - 1;
    if (r < 0 || r >= atlas.rows) return null;
    const code = atlas.codeAt(c, r);
    if (!code) return null;
    const meta = atlas.metaByCode.get(code);
    return meta ? { code, meta } : null;
  }

  function clearHover() {
    if (!view.hoverCode) {
      hideTip();
      return;
    }
    view.hoverCode = 0;
    view.hoverColor = 0;
    stage.classList.remove('is-country');
    hideTip();
    if (reduced.matches || !view.raf) draw(performance.now());
  }

  /* --- drawing ------------------------------------------------------------ */
  function makeStars() {
    const out = [];
    for (let i = 0; i < 90; i += 1) {
      const h = Math.imul(i + 7, 2654435761) >>> 0;
      out.push({
        x: ((h & 0xFFFF) / 0xFFFF) * 0.98 + 0.01,
        y: (((h >>> 16) & 0xFFFF) / 0xFFFF) * 0.96 + 0.02,
        a: 0.06 + (((h >>> 8) & 31) / 31) * 0.16,
        s: ((h >>> 4) & 1) ? 2 : 1,
      });
    }
    view.stars = out;
  }

  function draw(now) {
    const ctx = view.ctx;
    if (!ctx || !view.cw || !view.ch) return;
    const W = view.cw;
    const H = view.ch;
    const dpr = view.dpr || 1;
    const R = Math.min(W * 0.40, H * 0.43) * view.zoom;
    const cx = W * 0.44;
    const cy = H * 0.52;
    const cosYaw = Math.cos(view.yaw);
    const sinYaw = Math.sin(view.yaw);
    const cosT = Math.cos(view.tilt);
    const sinT = Math.sin(view.tilt);

    view.geoFrame = { cx, cy, R, cosYaw, sinYaw, cosT, sinT };

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    stepFade(now);

    // stars
    ctx.fillStyle = 'rgba(244,241,234,0.16)';
    for (const s of view.stars) {
      ctx.globalAlpha = s.a;
      ctx.fillRect(Math.round(s.x * W), Math.round(s.y * H), s.s, s.s);
    }
    ctx.globalAlpha = 1;

    // orbit ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.34);
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.20, R * 0.30, 0, 0, TAU);
    ctx.strokeStyle = 'rgba(123,92,255,0.18)';
    ctx.lineWidth = Math.max(0.8, dpr * 0.4);
    ctx.stroke();
    const satA = (now / 24000) * TAU;
    ctx.fillStyle = 'rgba(123,92,255,0.75)';
    ctx.fillRect(Math.cos(satA) * R * 1.2 - 1, Math.sin(satA) * R * 0.30 - 1, 2, 2);
    ctx.restore();

    // atmosphere
    const atmo = ctx.createRadialGradient(cx, cy, R * 0.90, cx, cy, R * 1.25);
    atmo.addColorStop(0, 'rgba(53,224,255,0)');
    atmo.addColorStop(0.55, 'rgba(53,224,255,0.10)');
    atmo.addColorStop(1, 'rgba(53,224,255,0)');
    ctx.fillStyle = atmo;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.25, 0, TAU);
    ctx.fill();

    // sphere
    const sphere = ctx.createRadialGradient(cx - R * 0.34, cy - R * 0.40, R * 0.08, cx, cy, R * 1.02);
    sphere.addColorStop(0, '#121a2c');
    sphere.addColorStop(0.55, '#0a0f1a');
    sphere.addColorStop(1, '#05060b');
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();

    function project(v) {
      const x = v.x * cosYaw - v.z * sinYaw;
      const z = v.x * sinYaw + v.z * cosYaw;
      const y2 = v.y * cosT - z * sinT;
      const z2 = v.y * sinT + z * cosT;
      return { x, y: y2, z: z2 };
    }

    // graticule
    function strokeCurve(points, style) {
      ctx.beginPath();
      let started = false;
      for (const v of points) {
        const p = project(v);
        if (p.z <= 0.02) { started = false; continue; }
        const x = cx + R * p.x;
        const y = cy - R * p.y;
        if (started) ctx.lineTo(x, y);
        else { ctx.moveTo(x, y); started = true; }
      }
      ctx.strokeStyle = style;
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(0.6, dpr * 0.35);
    for (const pts of graticule) strokeCurve(pts, 'rgba(244,241,234,0.05)');
    strokeCurve(equator, 'rgba(53,224,255,0.09)');

    // screen-space pixel surface: one stable square per buffer pixel
    paintSurface(cosYaw, sinYaw, cosT, sinT);
    if (offCtx) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, cx - R, cy - R, R * 2, R * 2);
      ctx.imageSmoothingEnabled = true;
    }

    // exchange city markers (hubs are DOM dots)
    for (const city of CITIES) {
      if (city.hub) continue;
      const p = project(city.vec);
      if (p.z <= 0.06) continue;
      const x = cx + R * p.x;
      const y = cy - R * p.y;
      ctx.fillStyle = 'rgba(244,241,234,0.42)';
      ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, Math.max(2, dpr), Math.max(2, dpr));
    }

    // great-circle relay arcs + packets
    arcs.forEach((points, idx) => {
      ctx.beginPath();
      let started = false;
      for (const v of points) {
        const p = project(v);
        if (p.z <= 0.02) { started = false; continue; }
        const x = cx + R * p.x;
        const y = cy - R * p.y;
        if (started) ctx.lineTo(x, y);
        else { ctx.moveTo(x, y); started = true; }
      }
      ctx.strokeStyle = 'rgba(53,224,255,0.10)';
      ctx.lineWidth = Math.max(0.7, dpr * 0.35);
      ctx.stroke();

      const t = ((now / 15000) + idx * 0.17) % 1;
      const packet = project(points[Math.floor(t * (points.length - 1))]);
      if (packet.z > 0.02) {
        const x = cx + R * packet.x;
        const y = cy - R * packet.y;
        const s = Math.max(1.4, dpr * 0.8);
        ctx.fillStyle = 'rgba(215,255,62,0.16)';
        ctx.fillRect(x - s * 2, y - s * 2, s * 4, s * 4);
        ctx.fillStyle = 'rgba(215,255,62,0.95)';
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
    });

    // shading + rim
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.clip();
    const shade = ctx.createRadialGradient(cx - R * 0.36, cy - R * 0.42, R * 0.05, cx, cy, R * 1.02);
    shade.addColorStop(0, 'rgba(255,255,255,0.08)');
    shade.addColorStop(0.55, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(3,4,9,0.78)');
    ctx.fillStyle = shade;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.strokeStyle = 'rgba(53,224,255,0.26)';
    ctx.lineWidth = Math.max(1, dpr * 0.5);
    ctx.stroke();

    // move DOM hubs
    MARKETS.forEach((market) => {
      const btn = hubEls.get(market.id);
      if (!btn) return;
      const p = project(market.vec);
      const front = p.z > 0.06;
      btn.style.opacity = front ? (p.z < 0.16 ? '0.35' : '1') : '0';
      btn.style.pointerEvents = front ? 'auto' : 'none';
      btn.classList.toggle('is-left', p.x > 0);
      btn.classList.toggle('is-edge', p.z < 0.30);
      if (front) {
        const x = cx + R * p.x;
        const y = cy - R * p.y;
        btn.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
        if (!btn.__front) {
          btn.__front = true;
          btn.tabIndex = 0;
          btn.removeAttribute('aria-hidden');
        }
      } else if (btn.__front) {
        btn.__front = false;
        btn.tabIndex = -1;
        btn.setAttribute('aria-hidden', 'true');
      }
    });
  }

  /* --- interaction -------------------------------------------------------- */
  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
  function wrapAngle(a) {
    let out = a;
    while (out > Math.PI) out -= TAU;
    while (out < -Math.PI) out += TAU;
    return out;
  }

  function resetView() {
    view.reset = {
      yaw: view.yaw + wrapAngle(-0.72 - view.yaw),
      tilt: 0.22,
    };
    view.yawVel = 0;
    view.resumeAt = performance.now() + 900;
    if (reduced.matches) {
      view.yaw = view.reset.yaw;
      view.tilt = view.reset.tilt;
      view.reset = null;
      draw(performance.now());
    }
  }

  function chartCountry(code) {
    const meta = atlas.metaByCode.get(code);
    if (meta && meta.indexId) window.PIXL?.selectAsset?.(meta.indexId, true);
  }

  function endDrag(event) {
    if (!view.dragging) return;
    view.dragging = false;
    stage.classList.remove('is-drag');
    view.resumeAt = performance.now() + 1200;
    try {
      if (event && stage.hasPointerCapture?.(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    if (reduced.matches) draw(performance.now());
  }

  stage.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest('.wm-hub')) return;
    view.dragging = true;
    view.moved = 0;
    view.lastX = event.clientX;
    view.lastY = event.clientY;
    view.yawVel = 0;
    view.reset = null;
    stage.classList.add('is-drag');
    try { stage.setPointerCapture?.(event.pointerId); } catch { /* ignore */ }
    hideTip();
  });

  stage.addEventListener('pointermove', (event) => {
    if (event.target?.closest?.('.wm-hub')) return;
    if (view.dragging) {
      const dx = event.clientX - view.lastX;
      const dy = event.clientY - view.lastY;
      view.lastX = event.clientX;
      view.lastY = event.clientY;
      view.moved += Math.abs(dx) + Math.abs(dy);
      view.yaw += dx * 0.006;
      view.tilt = clamp(view.tilt + dy * 0.004, -0.55, 0.65);
      view.yawVel = clamp(dx * 0.24, -5, 5);
      if (reduced.matches) draw(performance.now());
      return;
    }

    if (!canHover) return;
    const rect = stage.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const hit = pickCountry(sx, sy);
    if (!hit) {
      clearHover();
      return;
    }
    if (hit.code !== view.hoverCode) {
      view.hoverCode = hit.code;
      view.hoverColor = packRGB(hoverRGB(hit.code));
      stage.classList.toggle('is-country', Boolean(hit.meta.indexId));
      if (reduced.matches || !view.raf) draw(performance.now());
    }
    tipMode = { kind: 'country', code: hit.code, x: sx, y: sy };
    renderTip();
  });

  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', (event) => {
    view.moved = 99;
    endDrag(event);
  });

  stage.addEventListener('pointerenter', () => { view.stageHover = true; });
  stage.addEventListener('pointerleave', () => {
    view.stageHover = false;
    clearHover();
  });

  stage.addEventListener('click', (event) => {
    if (view.moved > 6) return;
    if (event.detail > 1) return;
    if (event.target.closest('.wm-hub')) return;
    if (view.hoverCode) chartCountry(view.hoverCode);
  });

  stage.addEventListener('dblclick', (event) => {
    if (event.target.closest('.wm-hub')) return;
    resetView();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      clearHover();
      hideTip();
    }
  });

  /* --- sizing / animation ------------------------------------------------- */
  function resize() {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = rect.width;
    const ch = rect.height;
    const w = Math.round(cw * dpr);
    const h = Math.round(ch * dpr);
    if (w === canvas.width && h === canvas.height && view.dpr === dpr) return;
    view.cw = cw;
    view.ch = ch;
    view.dpr = dpr;
    canvas.width = w;
    canvas.height = h;
    makeStars();
    hideTip();
    draw(performance.now());
  }

  function isPaused() {
    return reduced.matches
      || document.documentElement.classList.contains('motion-paused')
      || document.hidden;
  }

  function frame(now) {
    view.raf = 0;
    if (!view.visible || isPaused()) return;
    view.raf = requestAnimationFrame(frame);
    if (now - view.last < 41) return;
    const dt = Math.min(0.08, Math.max(0.001, (now - view.last) / 1000));
    view.last = now;

    if (view.reset) {
      view.yaw += (view.reset.yaw - view.yaw) * 0.16;
      view.tilt += (view.reset.tilt - view.tilt) * 0.16;
      if (Math.abs(view.reset.yaw - view.yaw) < 0.003 && Math.abs(view.reset.tilt - view.tilt) < 0.003) {
        view.yaw = view.reset.yaw;
        view.tilt = view.reset.tilt;
        view.reset = null;
      }
    } else if (!view.dragging) {
      const spinPaused = view.stageHover || view.hoverId || view.focusId || now < view.resumeAt;
      if (Math.abs(view.yawVel) > 0.01) {
        view.yaw += view.yawVel * dt;
        view.yawVel *= Math.pow(0.93, dt * 60);
      } else {
        view.yawVel = 0;
        if (!spinPaused) view.yaw += 0.05 * dt;
      }
    }

    draw(now);
  }

  function start() {
    if (reduced.matches || view.raf || !view.visible || isPaused()) return;
    view.last = performance.now();
    view.raf = requestAnimationFrame(frame);
  }

  function stop() {
    if (view.raf) cancelAnimationFrame(view.raf);
    view.raf = 0;
  }

  function sync() {
    if (isPaused() || !view.visible) {
      stop();
      hideTip();
      draw(performance.now());
    } else {
      start();
    }
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(resize).observe(stage);
  } else {
    window.addEventListener('resize', resize);
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      view.visible = Boolean(entries[0]?.isIntersecting);
      sync();
    }, { threshold: 0.01 }).observe(stage);
  }

  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener?.('change', sync);
  window.addEventListener('pixl:motion', sync);
  window.addEventListener('pixl:snapshot', refresh);
  window.addEventListener('pixl:ticks', refresh);

  if (el.utc) {
    const tick = () => { el.utc.textContent = `${new Date().toISOString().slice(11, 19)} UTC`; };
    tick();
    window.setInterval(tick, 1000);
  }

  if (el.hint) el.hint.textContent = 'Drag to spin · hover a country · click to chart its index';

  resize();
  refresh();
  start();
})();
