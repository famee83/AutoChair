export interface Material {
  id: string
  name: string
  density: number // g/cm³
  E: number // MPa
  nu: number
  yieldMPa: number
  appearance: string
}

export interface Appearance {
  id: string
  name: string
  color: string
  metalness: number
  roughness: number
  clearcoat?: number
  anisotropy?: number
  transmission?: number
  ior?: number
  tex?: 'brushed' | 'carbon' | 'none'
  opacity?: number
  category: 'Metal' | 'Anodized' | 'Plastic' | 'Composite' | 'Glass'
}

export const MATERIALS: Material[] = [
  { id: 'al6061', name: 'Aluminum 6061', density: 2.7, E: 68900, nu: 0.33, yieldMPa: 276, appearance: 'brushed-al' },
  { id: 'steel', name: 'Steel (Mild)', density: 7.85, E: 200000, nu: 0.29, yieldMPa: 250, appearance: 'steel' },
  { id: 'ss304', name: 'Stainless Steel 304', density: 8.0, E: 193000, nu: 0.29, yieldMPa: 215, appearance: 'stainless' },
  { id: 'brass', name: 'Brass', density: 8.5, E: 100000, nu: 0.34, yieldMPa: 200, appearance: 'brass' },
  { id: 'copper', name: 'Copper', density: 8.96, E: 117000, nu: 0.34, yieldMPa: 70, appearance: 'copper' },
  { id: 'ti6al4v', name: 'Titanium Ti-6Al-4V', density: 4.43, E: 113800, nu: 0.34, yieldMPa: 880, appearance: 'titanium' },
  { id: 'abs', name: 'ABS Plastic', density: 1.04, E: 2300, nu: 0.35, yieldMPa: 40, appearance: 'abs' },
  { id: 'cfrp', name: 'Carbon Fiber (CFRP)', density: 1.6, E: 70000, nu: 0.1, yieldMPa: 600, appearance: 'carbon' },
  { id: 'acrylic', name: 'Acrylic (PMMA)', density: 1.18, E: 3200, nu: 0.37, yieldMPa: 70, appearance: 'acrylic' },
]

export const APPEARANCES: Appearance[] = [
  { id: 'brushed-al', name: 'Brushed Aluminum', color: '#cfd3d8', metalness: 1, roughness: 0.38, anisotropy: 0.85, tex: 'brushed', category: 'Metal' },
  { id: 'anod-red', name: 'Anodized Aluminum – Red', color: '#b3121c', metalness: 0.9, roughness: 0.32, anisotropy: 0.4, tex: 'brushed', category: 'Anodized' },
  { id: 'anod-black', name: 'Anodized Aluminum – Black', color: '#17181b', metalness: 0.9, roughness: 0.35, anisotropy: 0.4, tex: 'brushed', category: 'Anodized' },
  { id: 'anod-blue', name: 'Anodized Aluminum – Blue', color: '#1f4fb8', metalness: 0.9, roughness: 0.32, anisotropy: 0.4, tex: 'brushed', category: 'Anodized' },
  { id: 'chrome', name: 'Chrome', color: '#ffffff', metalness: 1, roughness: 0.04, category: 'Metal' },
  { id: 'stainless', name: 'Stainless Steel', color: '#c8cacc', metalness: 1, roughness: 0.28, anisotropy: 0.5, tex: 'brushed', category: 'Metal' },
  { id: 'steel', name: 'Steel', color: '#9a9ea3', metalness: 1, roughness: 0.42, category: 'Metal' },
  { id: 'brass', name: 'Brass', color: '#d4a63c', metalness: 1, roughness: 0.25, category: 'Metal' },
  { id: 'copper', name: 'Copper', color: '#c4743c', metalness: 1, roughness: 0.22, category: 'Metal' },
  { id: 'titanium', name: 'Titanium', color: '#8c8a86', metalness: 1, roughness: 0.34, anisotropy: 0.3, category: 'Metal' },
  { id: 'abs', name: 'ABS Plastic', color: '#2d3036', metalness: 0, roughness: 0.45, clearcoat: 0.2, category: 'Plastic' },
  { id: 'abs-white', name: 'ABS Plastic – White', color: '#ececec', metalness: 0, roughness: 0.4, clearcoat: 0.25, category: 'Plastic' },
  { id: 'carbon', name: 'Carbon Fiber', color: '#202226', metalness: 0.4, roughness: 0.28, clearcoat: 1, tex: 'carbon', category: 'Composite' },
  { id: 'acrylic', name: 'Acrylic', color: '#d8f1ff', metalness: 0, roughness: 0.03, transmission: 0.95, ior: 1.49, opacity: 1, category: 'Glass' },
]

export const getMaterial = (id: string) => MATERIALS.find((m) => m.id === id) ?? MATERIALS[0]
export const getAppearance = (id: string) => APPEARANCES.find((a) => a.id === id) ?? APPEARANCES[0]
