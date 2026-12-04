import { describe, expect, it } from 'vitest'
import { LONG_BODY, hasRearView, nextView } from './vehicleView'

describe('vehicle views', () => {
  it('offers the rear view to long vehicles and to any vehicle towing', () => {
    expect(hasRearView(LONG_BODY - 1, false)).toBe(false)
    expect(hasRearView(LONG_BODY, false)).toBe(true)
    expect(hasRearView(4, true)).toBe(true)
  })

  it('cycles chase, cockpit, then rear when offered', () => {
    expect(nextView('chase', true)).toBe('cockpit')
    expect(nextView('cockpit', true)).toBe('rear')
    expect(nextView('rear', true)).toBe('chase')
    expect(nextView('cockpit', false)).toBe('chase')
    // The rear view taken away (trailer uncoupled): back to the chase camera.
    expect(nextView('rear', false)).toBe('chase')
  })
})
