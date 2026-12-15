/* Platform facts and the default (assumed) project.
   Everything here was drafted from general knowledge and is UNVERIFIED until checked against a service manual. */
(function (root) {
  var data = {
    transmissions: {
      ax15: { name: 'AX-15 5-speed manual', type: 'manual', gears: [3.83, 2.33, 1.44, 1.00, 0.79], source: '1998 TJ service manual, p. 21-38' },
      '4l60e': { name: '4L60E 4-speed automatic (from the donor truck)', type: 'auto', gears: [3.06, 1.63, 1.00, 0.70] }
    },
    transferCases: {
      np231: { name: 'New Process 231 (NP231J) part-time', low: 2.72, source: '1998 TJ service manual, p. 21-168' }
    },
    engines: {
      lm7: {
        name: '5.3L V8, Gen III iron-block truck engine (RPO LM7)',
        firingOrder: '1-8-7-2-6-5-4-3',
        // Year breaks are typical, not universal. Confirm on the actual engine.
        variants: [
          { from: 1999, to: 2002, throttle: 'cable', pcm: 'P01', fuelRail: 'return' },
          { from: 2003, to: 2003, throttle: 'dbw', pcm: 'P59', fuelRail: 'return' },
          { from: 2004, to: 2007, throttle: 'dbw', pcm: 'P59', fuelRail: 'returnless' }
        ]
      }
    },
    labels: {
      rearAxle: { dana35: 'Dana 35', dana44: 'Dana 44', other: 'Swapped / other' },
      emissions: { none: 'No emissions testing', testing: 'Emissions testing area', california: 'California' },
      gauges: { 'keep-jeep-pcm': 'Keep the Jeep computer to run the stock gauges', aftermarket: 'Aftermarket gauges' }
    },
    defaultProfile: {
      vehicle: {
        year: 1998, model: 'Wrangler TJ Sport', engine: '4.0L (242 cu in) inline six', transmission: 'ax15', transferCase: 'np231',
        frontAxle: 'dana30', rearAxle: 'dana35', axleRatio: 3.07, tireDiameter: 31,
        liftInches: 2, odometer: 150000, hasAC: true, emissions: 'none',
        mods: { sye: false, cvRearShaft: false, swapRadiator: false, electricFan: false }
      },
      donor: { engine: 'lm7', year: 2002, mileage: 140000, complete: true },
      build: { transmission: '4l60e', gauges: 'keep-jeep-pcm' }
    }
  };
  root.SwapData = root.SwapData || {};
  Object.assign(root.SwapData, data);
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
})(typeof window !== 'undefined' ? window : globalThis);
