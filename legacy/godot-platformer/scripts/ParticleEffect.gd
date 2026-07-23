extends GPUParticles2D
class_name ParticleEffect

@export var effect_type = "coin"
@export var duration = 1.0
@export var auto_free = true

var timer = 0.0

func _ready():
	# Set up particle effect based on type
	setup_effect()
	
	# Start the effect
	emitting = true
	
	if auto_free:
		# Auto-free after duration
		await get_tree().create_timer(duration).timeout
		queue_free()

func setup_effect():
	match effect_type:
		"coin":
			setup_coin_effect()
		"jump":
			setup_jump_effect()
		"land":
			setup_land_effect()
		"death":
			setup_death_effect()
		_:
			setup_default_effect()

func setup_coin_effect():
	# Coin collection effect
	amount = 10
	process_material = ParticleProcessMaterial.new()
	process_material.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	process_material.emission_sphere_radius = 5.0
	process_material.initial_velocity_min = 50.0
	process_material.initial_velocity_max = 100.0
	process_material.gravity = Vector2(0, 200)
	process_material.scale_min = 0.5
	process_material.scale_max = 1.0
	process_material.color_ramp = create_gradient_texture([Color.YELLOW, Color.ORANGE, Color.TRANSPARENT])

func setup_jump_effect():
	# Jump dust effect
	amount = 15
	process_material = ParticleProcessMaterial.new()
	process_material.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	process_material.emission_sphere_radius = 10.0
	process_material.initial_velocity_min = 30.0
	process_material.initial_velocity_max = 60.0
	process_material.gravity = Vector2(0, 50)
	process_material.scale_min = 0.3
	process_material.scale_max = 0.8
	process_material.color_ramp = create_gradient_texture([Color.GRAY, Color.WHITE, Color.TRANSPARENT])

func setup_land_effect():
	# Landing dust effect
	amount = 20
	process_material = ParticleProcessMaterial.new()
	process_material.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	process_material.emission_sphere_radius = 15.0
	process_material.initial_velocity_min = 20.0
	process_material.initial_velocity_max = 40.0
	process_material.gravity = Vector2(0, 30)
	process_material.scale_min = 0.2
	process_material.scale_max = 0.6
	process_material.color_ramp = create_gradient_texture([Color.BROWN, Color.GRAY, Color.TRANSPARENT])

func setup_death_effect():
	# Death explosion effect
	amount = 30
	process_material = ParticleProcessMaterial.new()
	process_material.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	process_material.emission_sphere_radius = 20.0
	process_material.initial_velocity_min = 100.0
	process_material.initial_velocity_max = 200.0
	process_material.gravity = Vector2(0, 100)
	process_material.scale_min = 0.5
	process_material.scale_max = 1.5
	process_material.color_ramp = create_gradient_texture([Color.RED, Color.ORANGE, Color.TRANSPARENT])

func setup_default_effect():
	# Default sparkle effect
	amount = 8
	process_material = ParticleProcessMaterial.new()
	process_material.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	process_material.emission_sphere_radius = 10.0
	process_material.initial_velocity_min = 30.0
	process_material.initial_velocity_max = 60.0
	process_material.gravity = Vector2(0, 50)
	process_material.scale_min = 0.3
	process_material.scale_max = 0.8
	process_material.color_ramp = create_gradient_texture([Color.WHITE, Color.CYAN, Color.TRANSPARENT])

func create_gradient_texture(colors: Array) -> GradientTexture1D:
	var gradient = Gradient.new()
	for i in range(colors.size()):
		gradient.add_point(float(i) / (colors.size() - 1), colors[i])
	
	var gradient_texture = GradientTexture1D.new()
	gradient_texture.gradient = gradient
	return gradient_texture

# Static method to create effects
static func create_effect(effect_type: String, position: Vector2, parent: Node = null):
	var effect_scene = preload("res://scenes/ParticleEffect.tscn")
	var effect = effect_scene.instantiate()
	effect.effect_type = effect_type
	effect.global_position = position
	
	if parent:
		parent.add_child(effect)
	else:
		# Add to current scene
		get_tree().current_scene.add_child(effect)
	
	return effect 