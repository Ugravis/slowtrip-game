/** Driving views (V cycles them): chase camera behind the vehicle, the driver's seat, or the rear view. */
export type VehicleView = 'chase' | 'cockpit' | 'rear'

/** Body length from which a vehicle alone gets the rear view, in meters: the rigid and military trucks. */
export const LONG_BODY = 9

/** Whether the rear view is offered: a long vehicle, or any vehicle towing a trailer. */
export const hasRearView = (bodyLength: number, towing: boolean): boolean => towing || bodyLength >= LONG_BODY

/** The view after `view`: chase, cockpit, then rear when offered. */
export const nextView = (view: VehicleView, rear: boolean): VehicleView =>
  view === 'chase' ? 'cockpit' : view === 'cockpit' && rear ? 'rear' : 'chase'
