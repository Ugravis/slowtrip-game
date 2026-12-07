import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import type { Material, Mesh, MeshStandardMaterial } from 'three'
import { prepareModelMaterial } from './BodyModel'
import { usePaintMaterials } from './VehiclePaint'
import { WHEEL_RIM, WHEEL_TIRE } from './bodyModels'
import { Wheel, type WheelHandles } from './Wheel'

/**
 * A wheel drawn from a body model's wheel parts, the rig's tire material on its tire. Mirrored on the
 * left side: the model's outer face looks toward +X. Nothing when the model has no wheel.
 */
export const ModelWheel = ({ url, handles, mirror }: { url: string; handles: WheelHandles; mirror: boolean }) => {
  const { nodes } = useGLTF(url)
  const paint = usePaintMaterials()
  const parts = useMemo(() => {
    const tire = nodes[WHEEL_TIRE] as Mesh | undefined
    const rim = nodes[WHEEL_RIM] as Mesh | undefined
    if (!tire || !rim) return null
    prepareModelMaterial(rim.material as Material)
    const rimMaterial = paint?.palette ?? (rim.material as Material)
    // The model's rubber, unlit by the load (the rig's squash material, the model's color).
    handles.plain = true
    handles.tire.color.copy((tire.material as MeshStandardMaterial).color)
    handles.tire.map = (tire.material as MeshStandardMaterial).map
    handles.tire.needsUpdate = true
    return { tire: tire.geometry, rim: rim.geometry, rimMaterial }
  }, [nodes, handles, paint])
  return parts && <Wheel tire={parts.tire} rim={parts.rim} rimMaterial={parts.rimMaterial} handles={handles} mirror={mirror} />
}
