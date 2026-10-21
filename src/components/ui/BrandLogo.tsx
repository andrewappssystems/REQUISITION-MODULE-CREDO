type BrandLogoProps = {
  variant?: 'sidebar' | 'header' | 'login'
}

const VARIANT_CLASSES = {
  sidebar: 'h-32 w-32',
  header: 'h-12 w-12',
  login: 'h-44 w-44',
}

export function BrandLogo({ variant = 'header' }: BrandLogoProps) {
  return (
    <img
      src="/credo-logo.png"
      alt="Credo Management Limited"
      className={`block flex-shrink-0 rounded-lg bg-white object-contain ${VARIANT_CLASSES[variant]}`}
    />
  )
}
