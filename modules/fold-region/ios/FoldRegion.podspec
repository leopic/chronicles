Pod::Spec.new do |s|
  s.name           = 'FoldRegion'
  s.version        = '1.0.0'
  s.summary        = 'Finds the fold of an open foldable iPhone'
  s.description    = 'Reads the division region of the screen (UIView.reservedRegions, iOS 27.1).'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
