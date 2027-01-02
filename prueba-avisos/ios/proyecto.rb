require "xcodeproj"
dir = ARGV[0]
project = Xcodeproj::Project.new("#{dir}/Prueba.xcodeproj")
target = project.new_target(:ui_test_bundle, "Prueba", :ios, "16.4")
target.add_file_references([project.new_group("Prueba").new_file("#{dir}/Prueba.swift")])
target.build_configurations.each do |c|
  c.build_settings.merge!("PRODUCT_BUNDLE_IDENTIFIER" => "com.kredimax.prueba", "GENERATE_INFOPLIST_FILE" => "YES",
    "SWIFT_VERSION" => "5.0", "CODE_SIGN_IDENTITY" => "-", "PRODUCT_NAME" => "Prueba")
end
project.save
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(target, false)
scheme.add_test_target(target)
scheme.save_as(project.path, "Prueba")
