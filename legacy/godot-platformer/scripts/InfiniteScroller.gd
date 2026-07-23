extends Node2D
class_name InfiniteScroller

@export var initial_speed = 200.0
@export var speed_increase_rate = 5.0
@export var max_speed = 800.0
@export var platform_spacing = 200.0
@export var min_platform_width = 80.0
@export var max_platform_width = 200.0
@export var min_platform_height = 150.0
@export var max_platform_height = 300.0
@export var player_fixed_x = 200.0  # Fixed X position for player
@export var start_delay = 2.0  # Delay before starting platform moves

@onready var player = get_node("../Player")
@onready var camera = get_node("../Camera2D")
@onready var starting_platform = get_node("../StartingPlatform")

var current_speed = 200.0
var last_platform_x = 400.0
var platforms = []
var coins = []
var game_time = 0.0
var world_offset = 0.0  # Tracks how far the world has moved
var is_game_started = false

func _ready():
	# Set player to fixed position
	if player:
		player.position.x = player_fixed_x
		# Disable horizontal movement for player
		player.set_physics_process_internal(false)
		# Re-enable physics process but with custom movement
		player.set_physics_process_internal(true)
	
	# Set camera to fixed position
	if camera:
		camera.position.x = player_fixed_x
		camera.enabled = false  # Disable camera following
	
	# Add starting platform to tracking
	if starting_platform:
		platforms.append(starting_platform)

func _physics_process(delta):
	game_time += delta
	
	# Start the game after delay
	if not is_game_started and game_time >= start_delay:
		is_game_started = true
	
	# Only move world if game has started
	if is_game_started:
		# Increase speed over time
		current_speed = min(initial_speed + (speed_increase_rate * (game_time - start_delay)), max_speed)
		
		# Move world to the left (simulating player moving right)
		world_offset += current_speed * delta
		
		# Move all platforms to the left
		move_platforms(delta)
		
		# Generate new platforms
		generate_platforms()
		
		# Clean up old platforms
		cleanup_platforms()
	
	# Handle player physics manually
	handle_player_physics(delta)

func handle_player_physics(delta):
	if not player:
		return
	
	# Get the gravity from the project settings
	var gravity = ProjectSettings.get_setting("physics/2d/default_gravity")
	
	# Add gravity
	if not player.is_on_floor():
		player.velocity.y += gravity * delta
	
	# Handle jump input with variable height
	if Input.is_action_just_pressed("jump") and player.is_on_floor():
		player.velocity.y = player.jump_velocity
		player.current_jump_velocity = player.jump_velocity
		player.is_jumping = true
		player.jump_hold_time = 0.0
	
	# Handle jump hold for variable height
	if Input.is_action_pressed("jump") and player.is_jumping:
		player.jump_hold_time += delta
		# Increase jump velocity while held
		player.current_jump_velocity = min(player.jump_velocity - (player.jump_charge_rate * player.jump_hold_time), player.max_jump_velocity)
		player.velocity.y = player.current_jump_velocity
	
	if Input.is_action_just_released("jump"):
		player.is_jumping = false
	
	# Reset jumping state when on ground
	if player.is_on_floor():
		player.is_jumping = false
	
	# Move player vertically only
	player.move_and_slide()
	
	# Keep player at fixed X position
	player.position.x = player_fixed_x

func move_platforms(delta):
	for platform in platforms:
		if platform and is_instance_valid(platform):
			platform.position.x -= current_speed * delta
	
	for coin in coins:
		if coin and is_instance_valid(coin):
			coin.position.x -= current_speed * delta

func generate_platforms():
	# Check if we need to generate a new platform
	if last_platform_x - world_offset < 800:
		create_new_platform()

func create_new_platform():
	# Random platform properties
	var platform_width = randf_range(min_platform_width, max_platform_width)
	var platform_height = randf_range(min_platform_height, max_platform_height)
	
	# Create platform
	var platform = StaticBody2D.new()
	platform.position = Vector2(last_platform_x, platform_height)
	
	# Set proper collision layers
	platform.collision_layer = 1
	platform.collision_mask = 1
	
	# Add collision shape with more precise hitbox
	var collision_shape = CollisionShape2D.new()
	var rect_shape = RectangleShape2D.new()
	rect_shape.size = Vector2(platform_width, 24)  # Slightly thinner for better precision
	collision_shape.shape = rect_shape
	collision_shape.position = Vector2(0, -4)  # Move collision up slightly
	platform.add_child(collision_shape)
	
	# Add visual
	var visual = ColorRect.new()
	visual.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	visual.size = Vector2(platform_width, 32)
	visual.color = Color(0.1, 0.5, 0.1, 1)
	platform.add_child(visual)
	
	# Add to scene and tracking
	add_child(platform)
	platforms.append(platform)
	
	# Update last platform position
	last_platform_x += platform_spacing
	
	# Randomly add coins
	if randf() < 0.8:  # 80% chance to spawn a coin
		create_coin(platform.position, platform_width)

func create_coin(platform_pos: Vector2, platform_width: float):
	var coin = Area2D.new()
	coin.position = Vector2(
		platform_pos.x + randf_range(-platform_width/2 + 20, platform_width/2 - 20),
		platform_pos.y - 50
	)
	
	# Add collision shape
	var collision_shape = CollisionShape2D.new()
	var circle_shape = CircleShape2D.new()
	circle_shape.radius = 12  # Slightly smaller for better precision
	collision_shape.shape = circle_shape
	coin.add_child(collision_shape)
	
	# Add visual
	var visual = ColorRect.new()
	visual.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	visual.size = Vector2(16, 16)
	visual.color = Color(1, 1, 0, 1)
	coin.add_child(visual)
	
	# Add script
	var collectible_script = load("res://scripts/Collectible.gd")
	coin.set_script(collectible_script)
	coin.add_to_group("collectibles")
	
	add_child(coin)
	coins.append(coin)

func cleanup_platforms():
	# Remove platforms that are far behind the player
	var cleanup_x = player_fixed_x - 1000
	
	for i in range(platforms.size() - 1, -1, -1):
		var platform = platforms[i]
		if platform and is_instance_valid(platform):
			if platform.position.x < cleanup_x:
				# Don't delete the starting platform, just move it
				if platform == starting_platform:
					platform.position.x = last_platform_x
					last_platform_x += platform_spacing
				else:
					platform.queue_free()
					platforms.remove_at(i)
	
	for i in range(coins.size() - 1, -1, -1):
		var coin = coins[i]
		if coin and is_instance_valid(coin):
			if coin.position.x < cleanup_x:
				coin.queue_free()
				coins.remove_at(i)

func get_current_speed() -> float:
	return current_speed if is_game_started else 0.0

func get_game_time() -> float:
	return game_time

func get_world_offset() -> float:
	return world_offset 